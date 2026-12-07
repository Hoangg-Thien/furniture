package furniture.model.admin.statistics;

import java.math.BigDecimal;

// Một dòng của bảng Top 5: số lượng và tiền hàng của một sản phẩm theo từng cột (12 tháng, 4 quý hoặc 5 năm).
public record ProductPeriodSalesDto(
        Long productId,
        String productName,
        long[] quantities,
        BigDecimal[] revenues,
        long totalQuantity,
        BigDecimal totalRevenue
) {
}
