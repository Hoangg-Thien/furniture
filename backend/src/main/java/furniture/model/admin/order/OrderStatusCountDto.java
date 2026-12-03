package furniture.model.admin.order;

// Số đơn của từng nhóm trạng thái cho bộ lọc quản trị.
public record OrderStatusCountDto(
        long total,
        long pending,
        long confirmed,
        long shipping,
        long completed,
        long cancelled
) {}
