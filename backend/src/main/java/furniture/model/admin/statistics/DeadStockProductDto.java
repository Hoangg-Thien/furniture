package furniture.model.admin.statistics;

import java.math.BigDecimal;

// Một sản phẩm trong báo cáo hàng tồn.
public record DeadStockProductDto(
        Long productId,
        String productName,
        String imageUrl,
        String unit,
        Integer currentStock,
        BigDecimal sellingPrice,
        Long daysSinceLastSold
) {
}
