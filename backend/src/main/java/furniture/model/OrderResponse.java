package furniture.model;

import java.math.BigDecimal;
import java.util.List;

// Phản hồi sau khi lưu đơn, gồm mã đơn, tiền đã tính và thông tin theo dõi.
public record OrderResponse(
        Long orderId,
        String orderCode,
        String status,
        BigDecimal totalAmount,
        String message,
        String guestToken,
        BigDecimal subtotal,
        BigDecimal discountAmount,
        BigDecimal shippingFee,
        List<OrderItemDto> items,
        Long voucherId,
        String voucherCode,
        String discountLabel) {
    // Gắn token khi trả kết quả cho đúng lần đặt của khách vãng lai.
    public OrderResponse withGuestToken(String token) {
        return new OrderResponse(orderId, orderCode, status, totalAmount, message, token, subtotal, discountAmount,
                shippingFee, items, voucherId, voucherCode, discountLabel);
    }
}

