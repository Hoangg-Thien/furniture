package furniture.model.admin.supplier;

import java.math.BigDecimal;

// Một dòng hàng của phiếu nhập dùng trong xem chi tiết.
public record PurchaseReceiptItemDto(
        Long receiptId,
        Long productId,
        String productName,
        String unit,
        Integer quantity,
        BigDecimal unitPrice,
        BigDecimal amount
) {}
