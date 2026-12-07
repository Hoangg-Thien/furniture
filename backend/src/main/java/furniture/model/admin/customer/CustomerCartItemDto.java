package furniture.model.admin.customer;

import java.math.BigDecimal;

// Một dòng giỏ lấy từ cơ sở dữ liệu trong chi tiết khách.
public record CustomerCartItemDto(
    Long productId,
    String productName,
    String productUnit,
    BigDecimal unitPrice,
    String imageUrl,
    Integer quantity,
    BigDecimal amount
) {}
