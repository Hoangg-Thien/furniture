package furniture.model.admin.promotion;

import java.util.List;
import furniture.model.OrderItemDto;

// Thông số giả định gửi khi quản trị mô phỏng áp voucher.
public record VoucherCheckRequest(Long customerId, List<OrderItemDto> items) {}
