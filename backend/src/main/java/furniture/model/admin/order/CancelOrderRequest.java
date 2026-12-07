package furniture.model.admin.order;

import jakarta.validation.constraints.NotBlank;

// Lý do dùng khi quản trị yêu cầu hủy đơn.
public record CancelOrderRequest(
        @NotBlank(message = "Vui lòng nhập lý do hủy đơn hàng")
        String reason
) {}
