package furniture.model;

import java.math.BigDecimal;

// Mã và dữ liệu giỏ dùng để kiểm tra khả năng áp voucher.
public record ValidateVoucherRequest(
        String code,
        BigDecimal subtotal,
        java.util.List<OrderItemDto> items) {
    public ValidateVoucherRequest(String code, BigDecimal subtotal) {
        this(code, subtotal, null);
    }
}

