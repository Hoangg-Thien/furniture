package furniture.model.admin.order;

import java.math.BigDecimal;

// Một dòng sản phẩm của đơn trong giao diện quản trị.
public record OrderItemDto(
        Long productId,
        String productName,
        String imageUrl,
        String unit,
        Integer quantity,
        BigDecimal unitPrice,
        BigDecimal amount
) {}
