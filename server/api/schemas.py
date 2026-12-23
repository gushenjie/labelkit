"""Pydantic schemas."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field

from server.db.models import FrameStatus, ProjectTaskType, TaskStatus, TaskType, UserRole, UserStatus


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=128)
    password: str = Field(min_length=1, max_length=256)


class AuthSessionOut(BaseModel):
    authenticated: bool = True
    id: str | None = None
    username: str
    display_name: str | None = None
    role: str | None = None
    expires_at: int
    token: str | None = None


class UserOut(BaseModel):
    id: str
    username: str
    display_name: str
    role: UserRole
    status: UserStatus
    created_at: datetime
    last_login_at: datetime | None = None

    model_config = {"from_attributes": True}


class UserCreate(BaseModel):
    username: str = Field(min_length=2, max_length=64)
    display_name: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=6, max_length=256)
    role: UserRole = UserRole.VIEWER


class UserUpdate(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=100)
    password: str | None = Field(default=None, min_length=6, max_length=256)
    role: UserRole | None = None
    status: UserStatus | None = None


class UserListSummaryOut(BaseModel):
    total: int = 0
    active: int = 0
    admins: int = 0


class UserListOut(BaseModel):
    summary: UserListSummaryOut
    items: list[UserOut] = Field(default_factory=list)


class AuditLogOut(BaseModel):
    id: str
    created_at: datetime
    actor: str
    action: str
    resource_type: str
    resource_id: str | None = None
    project_id: str | None = None
    project_name: str | None = None
    summary: str
    metadata: dict[str, Any] = Field(default_factory=dict)
    ip: str | None = None


class AuditLogListOut(BaseModel):
    items: list[AuditLogOut]
    total: int
    page: int
    page_size: int


class CategoryCreate(BaseModel):
    class_id: int
    name: str
    description: str = ""
    color: str = "#FF8C00"
    required: bool = True
    sort_order: int = 0


class CategoryOut(CategoryCreate):
    id: str

    model_config = {"from_attributes": True}


class ProjectCreate(BaseModel):
    name: str
    description: str = ""
    task_type: ProjectTaskType = ProjectTaskType.DETECT
    label_prompt: str = ""
    review_prompt: str = ""
    categories: list[CategoryCreate] = Field(default_factory=list)


class ProjectUpdate(BaseModel):
    name: str | None = None
    description: str | None = None
    label_prompt: str | None = None
    review_prompt: str | None = None


class ProjectOut(BaseModel):
    id: str
    name: str
    description: str
    task_type: ProjectTaskType
    label_prompt: str
    review_prompt: str
    created_by: str = "工作区管理员"
    created_at: datetime
    updated_at: datetime
    categories: list[CategoryOut] = Field(default_factory=list)
    frame_count: int = 0
    video_count: int = 0
    disk_usage_mb: float = 0.0
    has_custom_cover: bool = False

    model_config = {"from_attributes": True}


class ProjectDiskUsageOut(BaseModel):
    disk_usage_mb: float = 0.0


class ProjectCoverOut(BaseModel):
    cover_url: str
    has_custom_cover: bool = True


class ProjectOverviewOut(BaseModel):
    project: ProjectOut
    created_by: str = "工作区管理员"
    stats: dict[str, int] = Field(default_factory=dict)
    preview_frame_id: str | None = None
    model_count: int = 0
    latest_model_version: int | None = None
    task_count: int = 0
    completed_task_count: int = 0
    total_video_hours: float = 0.0
    active_annotators: int = 0


class ProjectDashboardSummaryOut(BaseModel):
    total_projects: int = 0
    total_data_items: int = 0
    active_annotators: int = 0
    total_video_hours: float = 0.0
    projects_last_30_days: int = 0
    data_items_last_30_days: int = 0
    completed_tasks_last_30_days: int = 0
    video_hours_last_30_days: float = 0.0


class ProjectDashboardOut(BaseModel):
    summary: ProjectDashboardSummaryOut
    projects: list[ProjectOverviewOut] = Field(default_factory=list)


class VideoOut(BaseModel):
    id: str
    filename: str
    duration_sec: float | None
    fps: float | None
    frame_count: int | None
    split: str
    extracted_count: int = 0
    file_bytes: int | None = None
    material_batch_id: str | None = None
    ingest_origin: str = "video"
    created_at: datetime

    model_config = {"from_attributes": True}


class AnnotationOut(BaseModel):
    id: str
    class_id: int
    x_center: float | None
    y_center: float | None
    width: float | None
    height: float | None
    confidence: float
    source: str

    model_config = {"from_attributes": True}


class FrameOut(BaseModel):
    id: str
    filename: str
    split: str
    status: FrameStatus
    note: str
    review_note: str
    source: str
    uncertainty: float
    video_id: str | None
    material_batch_id: str | None = None
    ingest_origin: str = "legacy"
    has_labels: bool = False
    annotations: list[AnnotationOut] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class TaskCreate(BaseModel):
    task_type: TaskType
    params: dict[str, Any] = Field(default_factory=dict)


class TrainResumeRequest(BaseModel):
    """续训时可覆盖的训练参数；未传字段沿用原任务参数。"""

    params: dict[str, Any] = Field(default_factory=dict)


class TaskOut(BaseModel):
    id: str
    project_id: str
    task_type: TaskType
    status: TaskStatus
    progress: int
    total: int
    params: dict[str, Any]
    result: dict[str, Any]
    log: str
    error: str
    cancel_requested: bool
    heartbeat_at: datetime | None
    retry_of_task_id: str | None
    created_at: datetime
    started_at: datetime | None
    finished_at: datetime | None
    can_resume: bool = False
    last_activity_at: datetime | None = None
    resume_from_task_id: str | None = None
    latest_resume_task_id: str | None = None

    model_config = {"from_attributes": True}


class GlobalTaskOut(TaskOut):
    project_name: str
    assignee: str
    priority: str


class FrameFeedback(BaseModel):
    status: FrameStatus
    note: str = ""


class BatchFrameFeedback(BaseModel):
    """将指定来源状态下的帧批量改为目标状态（默认人工确认）。"""

    from_statuses: list[FrameStatus] = Field(min_length=1)
    status: FrameStatus = FrameStatus.HUMAN_OK
    public_import_id: str | None = None


class AnnotationsUpdate(BaseModel):
    annotations: list[dict[str, Any]]
    status: FrameStatus = FrameStatus.HUMAN_OK


class TrainParams(BaseModel):
    epochs: int = Field(default=80, ge=1, le=1000)
    imgsz: int = Field(default=640, ge=32, le=4096)
    batch: int = Field(default=8, ge=1, le=1024)
    device: str = "auto"
    base_model: str = ""
    workers: int = Field(default=0, ge=0, le=64)
    patience: int | None = Field(default=None, ge=0, le=10_000)
    lr0: float | None = Field(default=None, gt=0, le=1.0)
    optimizer: str | None = None
    seed: int | None = Field(default=None, ge=0)
    close_mosaic: int | None = Field(default=None, ge=0, le=10_000)
    weight_decay: float | None = Field(default=None, ge=0.0, le=1.0)
    warmup_epochs: float | None = Field(default=None, ge=0.0, le=100.0)


class TrainParamsSuggestRequest(BaseModel):
    dataset_version_id: str | None = None


class SuggestedTrainParamsOut(BaseModel):
    epochs: int
    imgsz: int
    batch: int
    base_model: str
    workers: int
    patience: int
    lr0: float
    optimizer: str
    seed: int
    close_mosaic: int
    weight_decay: float
    warmup_epochs: float


class TrainParamsSuggestOut(BaseModel):
    params: SuggestedTrainParamsOut
    reason: str
    source: str


class VlmProfileOut(BaseModel):
    id: str
    name: str
    model: str
    base_url: str
    cost_per_image: float
    enabled: bool = True


class VlmProfileUpdate(BaseModel):
    id: str | None = None
    name: str = Field(min_length=1, max_length=128)
    model: str = Field(min_length=1, max_length=256)
    base_url: str = Field(min_length=1, max_length=512)
    cost_per_image: float = Field(default=0.02, ge=0)
    enabled: bool = True


class SettingsOut(BaseModel):
    dashscope_api_key_set: bool
    vlm_model: str
    vlm_base_url: str
    vlm_max_concurrency: int
    vlm_cost_per_image: float
    vlm_profiles: list[VlmProfileOut] = Field(default_factory=list)
    default_vlm_id: str = ""


class SettingsUpdate(BaseModel):
    dashscope_api_key: str | None = None
    vlm_model: str | None = None
    vlm_base_url: str | None = None
    vlm_max_concurrency: int | None = None
    vlm_cost_per_image: float | None = None
    vlm_profiles: list[VlmProfileUpdate] | None = None
    default_vlm_id: str | None = None


class ModelVersionOut(BaseModel):
    id: str
    version: int
    name: str
    filepath: str
    metrics: dict[str, Any]
    dataset_snapshot: dict[str, Any]
    dataset_version_id: str | None
    created_at: datetime

    model_config = {"from_attributes": True}


class BaseModelCandidateOut(BaseModel):
    """训练页可选基座：本项目或工作区其他项目的真实权重。"""

    id: str
    project_id: str
    project_name: str
    version: int
    name: str
    filepath: str
    task_type: str
    origin: str
    created_at: datetime


class BuiltinWeightOut(BaseModel):
    key: str
    name: str
    hint: str
    filename: str
    task: str
    cached: bool = False


class RegisterBuiltinModelsRequest(BaseModel):
    keys: list[str] | None = None


class RegisterBuiltinModelsOut(BaseModel):
    ok: bool = True
    created: list[ModelVersionOut]
    skipped_keys: list[str]
    downloaded: list[str]
    failed: list[str] = []
    task_type: str


class LabelEstimate(BaseModel):
    frame_count: int
    cost_per_image: float
    estimated_cost: float


class DatasetVersionCreate(BaseModel):
    val_ratio: float = Field(default=0.2, ge=0.05, le=0.5)


class DatasetVersionOut(BaseModel):
    id: str
    project_id: str
    version: int
    status: str
    checksum: str
    categories: list[dict[str, Any]]
    manifest: dict[str, Any]
    created_at: datetime

    model_config = {"from_attributes": True}


class DatasetVersionSummaryOut(BaseModel):
    id: str
    project_id: str
    project_name: str
    version: int
    status: str
    task_type: str
    checksum: str
    sample_count: int
    train_count: int
    val_count: int
    test_count: int
    class_count: int
    source_group_count: int
    linked_model_count: int
    created_at: datetime

    model_config = {"from_attributes": True}


class DatasetCatalogOut(BaseModel):
    total_versions: int
    project_count: int
    snapshot_sample_count: int
    linked_model_count: int
    total: int
    items: list[DatasetVersionSummaryOut]

    model_config = {"from_attributes": True}


class DatasetModelRefOut(BaseModel):
    id: str
    name: str
    version: int
    created_at: datetime

    model_config = {"from_attributes": True}


class DatasetTaskRefOut(BaseModel):
    id: str
    task_type: str
    status: str
    created_at: datetime

    model_config = {"from_attributes": True}


class DatasetSourceRefOut(BaseModel):
    provider: str
    title: str
    source_url: str

    model_config = {"from_attributes": True}


class DatasetVersionDetailOut(BaseModel):
    summary: DatasetVersionSummaryOut
    categories: list[dict[str, Any]]
    status_counts: dict[str, int]
    linked_models: list[DatasetModelRefOut]
    linked_tasks: list[DatasetTaskRefOut]
    trigger_sources: list[DatasetSourceRefOut]

    model_config = {"from_attributes": True}


class FramePage(BaseModel):
    items: list[FrameOut]
    next_cursor: str | None
    total: int


class PublicDatasetDiscoverRequest(BaseModel):
    query: str = Field(default="", max_length=500)
    roboflow_url: str = Field(default="", max_length=1000)


class PublicDatasetCandidateOut(BaseModel):
    provider: str
    source_ref: str
    source_version: str
    source_url: str
    title: str
    description: str
    license_name: str
    license_url: str
    license_fingerprint: str
    download_bytes: int | None
    image_count: int | None
    task_type: str | None
    classes: list[str] = Field(default_factory=list)
    updated_at: str = ""
    score: float = 0.0
    requires_manual_license_confirmation: bool = True
    recommendation_reason: str = ""
    stars: int | None = None
    downloads: int | None = None
    views: int | None = None
    thumbnail: str | None = None
    annotation_thumbnail: str | None = None


class PublicDatasetDiscoverOut(BaseModel):
    candidates: list[PublicDatasetCandidateOut]
    errors: dict[str, str] = Field(default_factory=dict)


class RoboflowPreviewOut(BaseModel):
    thumbnail: str | None = None
    annotation_thumbnail: str | None = None


class PublicDatasetFetchRequest(BaseModel):
    provider: str
    source_ref: str
    source_url: str = ""
    license_fingerprint: str = Field(min_length=64, max_length=64)
    license_confirmed: bool


class PublicDatasetPublishRequest(BaseModel):
    class_mapping: dict[str, int | None]
    warnings_confirmed: bool = False
    auto_label: bool = False
    cost_confirmed: bool = False
    training_params: TrainParams = Field(default_factory=TrainParams)


class PublicDatasetImportOut(BaseModel):
    id: str
    project_id: str
    provider: str
    source_ref: str
    source_version: str
    source_url: str
    title: str
    license_name: str
    license_url: str
    license_fingerprint: str
    state: str
    expected_download_bytes: int | None
    actual_download_bytes: int
    extracted_bytes: int
    artifact_checksum: str
    detected_format: str
    source_classes: list[dict[str, Any]]
    class_mapping: dict[str, int | None]
    suggested_mapping: dict[str, int | None] = Field(default_factory=dict)
    quality_report: dict[str, Any]
    review_frame_ids: list[str]
    fetch_task_id: str | None
    import_task_id: str | None
    dataset_version_id: str | None
    train_task_id: str | None
    estimated_vlm_cost: float = 0.0
    material_batch_id: str | None = None


class MaterialInventorySummaryOut(BaseModel):
    active_batch_count: int
    archived_batch_count: int
    usable_frame_count: int
    pending_batch_count: int
    intake_blocking_batch_count: int = 0
    review_batch_count: int = 0
    review_sample_count: int = 0
    first_review_import_id: str | None = None
    counts_by_origin: dict[str, int] = Field(default_factory=dict)

    model_config = {"from_attributes": True}


class MaterialBatchOut(BaseModel):
    id: str
    project_id: str
    origin: str
    title: str
    status: str
    frame_count: int
    usable_frame_count: int
    pending_frame_count: int
    frame_status_counts: dict[str, int] = Field(default_factory=dict)
    preview_frame_ids: list[str] = Field(default_factory=list)
    metadata: dict[str, Any] = Field(default_factory=dict)
    archived_at: datetime | None
    created_at: datetime
    updated_at: datetime
    next_action: str | None

    model_config = {"from_attributes": True}


class MaterialInventoryOut(BaseModel):
    summary: MaterialInventorySummaryOut
    items: list[MaterialBatchOut] = Field(default_factory=list)


class MaterialFrameItemOut(BaseModel):
    id: str
    filename: str
    status: str
    split: str
    created_at: datetime

    model_config = {"from_attributes": True}


class MaterialFramePageOut(BaseModel):
    items: list[MaterialFrameItemOut] = Field(default_factory=list)
    total: int
    offset: int
    limit: int


class MaterialBatchMutationOut(BaseModel):
    id: str
    archived_at: datetime | None


class MaterialBatchDeleteOut(BaseModel):
    ok: bool = True
    id: str
    removed_frames: int
    removed_videos: int
