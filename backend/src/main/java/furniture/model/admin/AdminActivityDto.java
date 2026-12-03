package furniture.model.admin;

import java.time.Instant;

// Thông báo hoạt động chứa mô tả và dữ liệu điều hướng tới bản ghi liên quan.
public record AdminActivityDto(Long id, String actorUsername, String module, Long recordId,
        String title, Instant createdAt) { }
