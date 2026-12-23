"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { api, type ModelPreviewSnapshot, type ModelPreviewStatus } from "@/lib/api";

type Category = { class_id: number; name: string; color: string };

type Props = {
  projectId: string;
  modelId: string;
  categories: Category[];
};

type PreviewPrefs = {
  rtspUrl: string;
  confidenceThreshold: number;
};

const STATUS_COPY: Record<ModelPreviewStatus, { label: string; detail: string }> = {
  STARTING: { label: "正在连接", detail: "正在加载模型并连接摄像头，通常需要 5～10 秒" },
  STREAMING: { label: "实时检测中", detail: "画面与检测结果正在持续更新" },
  RECONNECTING: { label: "正在重连", detail: "视频流中断，系统正在尝试恢复" },
  STOPPING: { label: "正在停止", detail: "正在释放摄像头与推理资源" },
  STOPPED: { label: "已停止", detail: "实时预览已经结束" },
  FAILED: { label: "预览失败", detail: "连接或推理未能继续" },
};

/** 模型实时预览默认摄像头地址 */
const DEFAULT_RTSP_URL =
  "rtsp://admin:warom7062@222.222.66.66:554/h264/ch1/main/av_stream";

const DEFAULT_PREFS: PreviewPrefs = {
  rtspUrl: DEFAULT_RTSP_URL,
  confidenceThreshold: 0.25,
};

function prefsKey(projectId: string, modelId: string) {
  return `labelkit.modelPreview.${projectId}.${modelId}`;
}

function loadPreviewPrefs(projectId: string, modelId: string): PreviewPrefs {
  if (typeof window === "undefined" || !projectId || !modelId) return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(prefsKey(projectId, modelId));
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<PreviewPrefs>;
    const confidence = Number(parsed.confidenceThreshold);
    const savedRtsp =
      typeof parsed.rtspUrl === "string" ? normalizeRtspInput(parsed.rtspUrl) : "";
    return {
      rtspUrl: savedRtsp || DEFAULT_PREFS.rtspUrl,
      confidenceThreshold:
        Number.isFinite(confidence) && confidence >= 0.01 && confidence <= 1
          ? confidence
          : DEFAULT_PREFS.confidenceThreshold,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function savePreviewPrefs(projectId: string, modelId: string, prefs: PreviewPrefs) {
  if (typeof window === "undefined" || !projectId || !modelId) return;
  try {
    window.localStorage.setItem(prefsKey(projectId, modelId), JSON.stringify(prefs));
  } catch {
    // 忽略私密模式等写入失败
  }
}

/** 清理粘贴带来的不可见字符、全角标点，避免校验误判 */
function normalizeRtspInput(value: string): string {
  return value
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/：/g, ":")
    .replace(/／/g, "/")
    .replace(/＠/g, "@")
    .trim();
}

function validRtspUrl(value: string): boolean {
  const raw = normalizeRtspInput(value);
  if (!raw) return false;
  // 密码含 @ # 等时 new URL 易失败，先用宽松正则识别 rtsp 结构
  if (/^rtsps?:\/\/\S+$/i.test(raw)) {
    const withoutScheme = raw.replace(/^rtsps?:\/\//i, "");
    const hostPart = withoutScheme.includes("@")
      ? withoutScheme.slice(withoutScheme.lastIndexOf("@") + 1)
      : withoutScheme;
    const host = hostPart.split("/")[0]?.split(":")[0]?.trim();
    return Boolean(host);
  }
  try {
    const parsed = new URL(raw);
    return (parsed.protocol === "rtsp:" || parsed.protocol === "rtsps:") && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

function validConfidence(value: number): boolean {
  return Number.isFinite(value) && value >= 0.01 && value <= 1;
}

function metricValue(value: number | null, suffix = ""): string {
  return value === null ? "—" : `${value}${suffix}`;
}

export function ModelRealtimePreview({
  projectId,
  modelId,
  categories,
}: Props) {
  const [rtspUrl, setRtspUrl] = useState(DEFAULT_PREFS.rtspUrl);
  const [confidenceThreshold, setConfidenceThreshold] = useState(DEFAULT_PREFS.confidenceThreshold);
  const [prefsReady, setPrefsReady] = useState(false);
  const [creating, setCreating] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [streamUrl, setStreamUrl] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<ModelPreviewSnapshot | null>(null);
  const [activeTarget, setActiveTarget] = useState("");
  const [error, setError] = useState("");
  const sessionRef = useRef<string | null>(null);
  const savedRtspRef = useRef("");

  const rtspOk = validRtspUrl(rtspUrl);
  const confidenceOk = validConfidence(confidenceThreshold);
  const canStart = prefsReady
    && rtspOk
    && confidenceOk
    && !creating
    && !stopping
    && !sessionId;
  const startBlockReason = !prefsReady
    ? ""
    : !normalizeRtspInput(rtspUrl)
      ? "请填写 RTSP 地址后再开始"
      : !rtspOk
        ? "地址需以 rtsp:// 或 rtsps:// 开头，并包含主机名或 IP"
        : !confidenceOk
          ? "置信度需在 0.01～1 之间"
          : "";
  const status = snapshot?.status ?? (sessionId || creating ? "STARTING" : null);
  const statusCopy = status ? STATUS_COPY[status] : null;
  const classRows = useMemo(
    () => Object.entries(snapshot?.classCounts ?? {}).sort((a, b) => b[1] - a[1]),
    [snapshot?.classCounts],
  );

  useEffect(() => {
    const prefs = loadPreviewPrefs(projectId, modelId);
    savedRtspRef.current = prefs.rtspUrl;
    setRtspUrl(prefs.rtspUrl);
    setConfidenceThreshold(prefs.confidenceThreshold);
    setPrefsReady(true);
  }, [modelId, projectId]);

  useEffect(() => {
    if (!sessionId) return;
    let disposed = false;
    let timer: ReturnType<typeof setInterval> | null = null;

    const poll = async () => {
      try {
        const next = await api.getModelPreview(projectId, modelId, sessionId);
        if (disposed) return;
        setSnapshot(next);
        if (next.status === "FAILED") {
          setError(next.errorMessage || "实时预览未能继续，请检查视频源与模型运行环境。");
        }
        if ((next.status === "FAILED" || next.status === "STOPPED") && timer) {
          clearInterval(timer);
          timer = null;
        }
      } catch (reason) {
        if (!disposed) {
          setError(reason instanceof Error ? reason.message : "未能刷新实时预览状态。");
        }
      }
    };

    void poll();
    timer = setInterval(() => void poll(), 1000);
    return () => {
      disposed = true;
      if (timer) clearInterval(timer);
    };
  }, [modelId, projectId, sessionId]);

  useEffect(() => () => {
    const activeSessionId = sessionRef.current;
    if (activeSessionId) {
      void api.stopModelPreview(projectId, modelId, activeSessionId, { keepalive: true }).catch(() => undefined);
    }
  }, [modelId, projectId]);

  const restoreFormFromPrefs = () => {
    setRtspUrl(savedRtspRef.current);
  };

  const startPreview = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const requestedUrl = normalizeRtspInput(rtspUrl);
    if (!prefsReady || !validRtspUrl(requestedUrl) || !confidenceOk || creating || stopping || sessionId) return;
    if (requestedUrl !== rtspUrl) setRtspUrl(requestedUrl);
    const prefs: PreviewPrefs = {
      rtspUrl: requestedUrl,
      confidenceThreshold,
    };
    savePreviewPrefs(projectId, modelId, prefs);
    savedRtspRef.current = requestedUrl;
    setCreating(true);
    setError("");
    setSnapshot(null);
    try {
      const created = await api.createModelPreview(projectId, modelId, {
        rtspUrl: requestedUrl,
        confidenceThreshold,
        inferenceFps: 0,
      });
      sessionRef.current = created.sessionId;
      setSessionId(created.sessionId);
      setStreamUrl(api.modelPreviewStreamUrl(created.streamPath));
      setActiveTarget("当前摄像头");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "无法创建实时预览，请重试。");
    } finally {
      setCreating(false);
    }
  };

  const stopPreview = async () => {
    const activeSessionId = sessionRef.current;
    if (!activeSessionId || stopping) return;
    setStopping(true);
    setError("");
    try {
      const stopped = await api.stopModelPreview(projectId, modelId, activeSessionId);
      setSnapshot(stopped);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "停止预览失败，请重试。");
      return;
    } finally {
      setStopping(false);
    }
    sessionRef.current = null;
    setSessionId(null);
    setStreamUrl(null);
    setActiveTarget("");
    restoreFormFromPrefs();
  };

  const resetTerminalSession = () => {
    sessionRef.current = null;
    setSessionId(null);
    setStreamUrl(null);
    setSnapshot(null);
    setActiveTarget("");
    setError("");
    restoreFormFromPrefs();
  };

  const sessionTerminal = snapshot?.status === "FAILED" || snapshot?.status === "STOPPED";

  return (
    <section className={`model-trial-workspace model-realtime-workspace model-realtime-workspace--${status?.toLowerCase() ?? "idle"}`}>
      <div className="model-realtime-toolbar">
        {!sessionId ? (
          <form className="model-realtime-form" onSubmit={startPreview}>
            <div className="model-realtime-form__row">
              <label className="model-realtime-source-field">
                <span>RTSP 地址</span>
                <input
                  type="text"
                  value={rtspUrl}
                  placeholder="rtsp://user:pass@host/path"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  onChange={(event) => setRtspUrl(event.target.value)}
                  onBlur={() => {
                    const next = normalizeRtspInput(rtspUrl);
                    if (next !== rtspUrl) setRtspUrl(next);
                  }}
                  onPaste={(event) => {
                    const text = event.clipboardData.getData("text");
                    if (!text) return;
                    event.preventDefault();
                    setRtspUrl(normalizeRtspInput(text));
                  }}
                />
              </label>
              <label className="model-realtime-param-field">
                <span>置信度</span>
                <input
                  type="number"
                  min="0.01"
                  max="1"
                  step="0.01"
                  value={Number.isFinite(confidenceThreshold) ? confidenceThreshold : ""}
                  onChange={(event) => {
                    const next = event.target.value === "" ? Number.NaN : Number(event.target.value);
                    setConfidenceThreshold(next);
                  }}
                  onBlur={() => {
                    if (!validConfidence(confidenceThreshold)) {
                      setConfidenceThreshold(DEFAULT_PREFS.confidenceThreshold);
                    }
                  }}
                />
              </label>
              <button type="submit" className={creating ? "is-loading" : undefined} disabled={!canStart} title={startBlockReason || undefined}>
                <Icon name={creating ? "refresh" : "play"} size={16} />
                {creating ? "正在创建…" : "开始实时预览"}
              </button>
            </div>
            {startBlockReason ? <p className="model-realtime-form__hint" role="status">{startBlockReason}</p> : null}
          </form>
        ) : (
          <div className="model-realtime-active-bar">
            <div className="model-realtime-active-source">
              <span className="model-realtime-source-icon" aria-hidden><Icon name="video" size={16} /></span>
              <strong>{activeTarget || "当前摄像头"}</strong>
              <small>置信度 {confidenceThreshold.toFixed(2)} · 推理不限速</small>
            </div>
            <button type="button" onClick={stopPreview} disabled={stopping || sessionTerminal}>
              <Icon name="x" size={16} />{stopping ? "正在停止…" : "停止预览"}
            </button>
          </div>
        )}
      </div>

      <div className="model-trial-result-layout model-realtime-layout">
        <section className="model-trial-image-panel">
          <header className="model-trial-panel-header">
            <div><strong>实时画面</strong></div>
            <span className="model-trial-panel-meta">单画面</span>
          </header>
          <div className="model-trial-stage model-realtime-stage">
            {!sessionId ? (
              <div className="model-realtime-empty">
                <span><Icon name="video" size={30} /></span>
                <strong>连接真实视频，检验训练结果</strong>
              </div>
            ) : sessionTerminal ? (
              <div
                className={`model-realtime-empty${snapshot?.status === "FAILED" ? " model-realtime-empty--error" : ""}`}
                role={snapshot?.status === "FAILED" ? "alert" : "status"}
              >
                <span><Icon name={snapshot?.status === "FAILED" ? "audit" : "video"} size={28} /></span>
                <strong>{snapshot?.status === "FAILED" ? "实时预览未能继续" : "实时预览已停止"}</strong>
                <p>{snapshot?.status === "FAILED"
                  ? snapshot.errorMessage || error || "请检查视频地址、网络、编码格式和模型运行环境。"
                  : "本次连接已结束，可以重新配置视频源并再次预览。"}</p>
                <button type="button" onClick={resetTerminalSession}>重新配置</button>
              </div>
            ) : streamUrl ? (
              <div className="model-realtime-stream-frame">
                <img src={streamUrl} alt="RTSP 模型实时检测画面" />
                {snapshot?.status !== "STREAMING" && (
                  <div className="model-realtime-stream-overlay">
                    <span />
                    <strong>{statusCopy?.label}</strong>
                    <p>{statusCopy?.detail}</p>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </section>

        <aside className="model-trial-result-panel" aria-live="polite">
          <header className="model-trial-result-panel__header">
            <div><span>运行状态</span><h2>{statusCopy?.label || "等待开始"}</h2></div>
          </header>

          <div className="model-realtime-metrics">
            <dl>
              <div><dt>画面尺寸</dt><dd>{snapshot?.frameWidth && snapshot.frameHeight ? `${snapshot.frameWidth} × ${snapshot.frameHeight}` : "—"}</dd></div>
              <div><dt>实际推理帧率</dt><dd>{snapshot ? metricValue(snapshot.inferenceFps, " FPS") : "—"}</dd></div>
              <div><dt>最近推理耗时</dt><dd>{metricValue(snapshot?.lastInferenceMs ?? null, " ms")}</dd></div>
            </dl>
            <section className="model-realtime-count-card">
              <span>当前目标</span>
              <strong>{snapshot?.detectionCount ?? 0}</strong>
              <small>个检测框</small>
            </section>
          </div>

          <section className="model-trial-detections model-realtime-classes">
            <div className="model-trial-detections__title"><strong>实时类别</strong><span>{classRows.length ? `${classRows.length} 类` : "等待结果"}</span></div>
            {classRows.length ? (
              <ol>
                {classRows.map(([name, count]) => {
                  const category = categories.find((item) => item.name === name);
                  return <li key={name}><i style={{ backgroundColor: category?.color || "#12A88F" }} /><span>{name}</span><strong>{count}</strong></li>;
                })}
              </ol>
            ) : (
              <div className="model-realtime-no-target">
                <Icon name="search" size={20} />
                <p>{sessionId ? "当前画面暂未识别到目标" : "开始预览后显示实时检测统计"}</p>
              </div>
            )}
          </section>

          {error && snapshot?.status !== "FAILED" && <p className="model-realtime-inline-error" role="alert"><Icon name="audit" size={15} />{error}</p>}
        </aside>
      </div>
    </section>
  );
}
