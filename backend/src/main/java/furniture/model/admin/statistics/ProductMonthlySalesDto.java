package furniture.model.admin.statistics;

import java.math.BigDecimal;

// Số lượng và tiền hàng một sản phẩm bán được trong một tháng (chỉ đơn đã giao).
public record ProductMonthlySalesDto(
        Long productId,
        String productName,
        Integer year,
        Integer month,
        Long quantity,
        BigDecimal revenue
) {
}
