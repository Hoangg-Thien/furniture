package furniture.model.admin.invoice;

import java.math.BigDecimal;

// Giá và số lượng một dòng sản phẩm thuộc chứng từ.
public record InvoiceItemDto(
        Long productId,
        String productName,
        String imageUrl,
        String unit,
        Integer quantity,
        BigDecimal unitPrice,
        BigDecimal amount
) {
}
