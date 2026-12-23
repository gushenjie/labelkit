"""Project material readiness policy shared by versioning and task entrypoints."""

from __future__ import annotations

from dataclasses import dataclass

from server.repositories.material_repository import MaterialBlockerDTO, MaterialRepository


@dataclass(frozen=True)
class MaterialReadinessDTO:
    ready: bool
    blockers: tuple[MaterialBlockerDTO, ...]


class MaterialReadinessError(RuntimeError):
    def __init__(self, blockers: tuple[MaterialBlockerDTO, ...]):
        titles = "、".join(item.title for item in blockers[:3])
        extra = f" 等 {len(blockers)} 个批次" if len(blockers) > 3 else ""
        hint = ""
        if any(item.next_action == "review" for item in blockers):
            hint = "；请先完成抽样复核"
        elif any(item.next_action == "extract" for item in blockers):
            hint = "；请先完成抽帧"
        elif any(item.next_action in {"continue_import", "retry"} for item in blockers):
            hint = "；请先处理未完成的导入"
        super().__init__(f"仍有素材批次未准备完成：{titles}{extra}{hint}" if titles else "仍有素材批次未准备完成")
        self.blockers = blockers


class MaterialReadinessService:
    def __init__(self, repository: MaterialRepository):
        self._repository = repository

    def inspect(self, project_id: str) -> MaterialReadinessDTO:
        blockers = self._repository.blockers(project_id)
        return MaterialReadinessDTO(ready=not blockers, blockers=blockers)

    def assert_current_pool_ready(self, project_id: str) -> None:
        result = self.inspect(project_id)
        if not result.ready:
            raise MaterialReadinessError(result.blockers)


def readiness_error_detail(error: MaterialReadinessError) -> dict:
    return {
        "message": str(error),
        "blockers": [
            {
                "batch_id": item.batch_id,
                "title": item.title,
                "status": item.status,
                "next_action": item.next_action,
            }
            for item in error.blockers
        ],
    }
