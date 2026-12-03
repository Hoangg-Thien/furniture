package furniture.model.admin.staff;

import java.time.LocalDateTime;

// Thông tin nhân viên dùng trong danh sách quản trị.
public record StaffSummaryDto(
    Long id,
    Long userId,
    String username,
    String fullName,
    String phone,
    String email,
    String address,
    Long handledOrdersCount,
    Long receiptsCount,
    Boolean isActive,
    LocalDateTime createdAt,
    String staffType
) {}
