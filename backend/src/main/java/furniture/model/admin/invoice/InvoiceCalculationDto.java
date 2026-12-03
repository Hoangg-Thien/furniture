package furniture.model.admin.invoice;

import java.math.BigDecimal;

// Các khoản tiền server trả cho phần xem trước hóa đơn.
public record InvoiceCalculationDto(
        Long orderId,
        BigDecimal originalSubtotal,
        BigDecimal orderDiscount,
        BigDecimal voucherDiscount,
        String voucherCode,
        boolean voucherValid,
        String voucherMessage,
        boolean includeVat,
        BigDecimal vatPercent,
        BigDecimal vatAmount,
        BigDecimal merchandiseSubtotal,
        BigDecimal shippingFee,
        BigDecimal finalAmount
) {
}
