package furniture.model.admin.invoice;

import java.math.BigDecimal;
import jakarta.validation.constraints.NotNull;

// Thông tin đơn và lựa chọn gửi khi xem trước hóa đơn.
public record PreviewInvoiceRequest(
        @NotNull(message = "Mã đơn hàng không được để trống")
        Long orderId,

        String voucherCode,
        Boolean includeVat,
        BigDecimal vatPercent
) {
}
