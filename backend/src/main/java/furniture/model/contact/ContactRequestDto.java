package furniture.model.contact;

import java.time.Instant;

// Bản ghi yêu cầu liên hệ hiển thị trong khu quản trị và chuông thông báo.
public record ContactRequestDto(
        Long id,
        Long customerId,
        String fullName,
        String email,
        String phone,
        String message,
        String status,
        String adminNote,
        Long handledBy,
        String handledByUsername,
        Instant handledAt,
        Instant createdAt
) {}
