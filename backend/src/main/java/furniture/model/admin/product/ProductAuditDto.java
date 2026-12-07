package furniture.model.admin.product;

import java.time.Instant;

// Thay đổi một trường sản phẩm kèm người thực hiện và thời điểm.
public record ProductAuditDto(Long id, Long actorUserId, String actorUsername, String fieldName,
        String oldValue, String newValue, Instant changedAt) {}
