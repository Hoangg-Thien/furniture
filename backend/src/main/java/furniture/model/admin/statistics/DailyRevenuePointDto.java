package furniture.model.admin.statistics;

import java.math.BigDecimal;

// Số liệu của một ngày trên biểu đồ xu hướng.
public record DailyRevenuePointDto(
        String dateLabel,
        BigDecimal salesRevenue,
        BigDecimal importCost,
        Long ordersCount
) {
}
