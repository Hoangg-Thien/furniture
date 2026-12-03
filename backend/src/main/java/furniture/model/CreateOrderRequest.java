package furniture.model;

import java.math.BigDecimal;
import java.util.List;

// Dữ liệu nhận từ checkout gồm người nhận, giỏ, ưu đãi và khóa lần đặt.
public record CreateOrderRequest(
        Long customerId,
        Long userId,
        String fullName,
        String phone,
        String address,
        String ward,
        String district,
        String city,
        BigDecimal totalAmount,
        Long voucherId,
        BigDecimal discountAmount,
        List<OrderItemDto> items,
        String paymentMethod,
        Boolean preferProductDiscounts,
        String checkoutKey) {
    public CreateOrderRequest {
        paymentMethod = (paymentMethod == null || paymentMethod.isBlank()) ? "COD" : paymentMethod.trim().toUpperCase();
        preferProductDiscounts = Boolean.TRUE.equals(preferProductDiscounts);
    }
    public CreateOrderRequest(Long customerId, Long userId, String fullName, String phone, String address,
            String ward, String district, String city, BigDecimal totalAmount, Long voucherId,
            BigDecimal discountAmount, List<OrderItemDto> items, Boolean preferProductDiscounts, String checkoutKey) {
        this(customerId, userId, fullName, phone, address, ward, district, city, totalAmount, voucherId, discountAmount,
                items, "COD", preferProductDiscounts, checkoutKey);
    }
    public CreateOrderRequest(Long customerId, Long userId, String fullName, String phone, String address,
            String ward, String district, String city, BigDecimal totalAmount, Long voucherId,
            BigDecimal discountAmount, List<OrderItemDto> items, Boolean preferProductDiscounts) {
        this(customerId, userId, fullName, phone, address, ward, district, city, totalAmount, voucherId, discountAmount,
                items, "COD", preferProductDiscounts, null);
    }
    public CreateOrderRequest(Long customerId, Long userId, String fullName, String phone, String address,
            String ward, String district, String city, BigDecimal totalAmount, Long voucherId,
            BigDecimal discountAmount, List<OrderItemDto> items, String paymentMethod) {
        this(customerId, userId, fullName, phone, address, ward, district, city, totalAmount, voucherId, discountAmount,
                items, paymentMethod, false, null);
    }
    public CreateOrderRequest(Long customerId, Long userId, String fullName, String phone, String address,
            String ward, String district, String city, BigDecimal totalAmount, Long voucherId,
            BigDecimal discountAmount, List<OrderItemDto> items) {
        this(customerId, userId, fullName, phone, address, ward, district, city, totalAmount, voucherId, discountAmount,
                items, "COD", false, null);
    }
}
