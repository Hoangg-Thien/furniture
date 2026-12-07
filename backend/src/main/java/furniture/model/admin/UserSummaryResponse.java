package furniture.model.admin;

import java.time.LocalDateTime;

// Dữ liệu tài khoản dùng cho danh sách quản trị.
public record UserSummaryResponse(
    Long id,
    String username,
    String role,
    Boolean isActive,
    LocalDateTime createdAt
) {}
