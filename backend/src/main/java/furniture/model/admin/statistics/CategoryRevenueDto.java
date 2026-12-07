package furniture.model.admin.statistics;

import java.math.BigDecimal;

// Dữ liệu doanh thu gộp theo danh mục cho biểu đồ báo cáo.
public record CategoryRevenueDto(
        Long categoryId,
        String categoryName,
        BigDecimal totalRevenue,
        Long soldQuantity,
        Double percentage
) {
}
