package furniture.model;

import java.math.BigDecimal;

// Mức giảm và số tiền còn lại áp cho một dòng sản phẩm.
public record OrderItemDiscount(Long productId, BigDecimal originalAmount, BigDecimal discountAmount,
        BigDecimal finalAmount, String label) {}
