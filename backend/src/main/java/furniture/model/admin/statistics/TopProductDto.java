package furniture.model.admin.statistics;

import java.math.BigDecimal;

// Một sản phẩm trong báo cáo bán chạy.
public record TopProductDto(
        Long productId,
        String productName,
        String imageUrl,
        String unit,
        Long soldQuantity,
        BigDecimal totalRevenue,
        Integer currentStock
) {
}
