package furniture.model.admin.order;

import jakarta.validation.constraints.NotNull;

// Mã nhân viên được chọn để phụ trách đơn khi xác nhận.
public record ConfirmOrderRequest(
        @NotNull(message = "Vui lòng chọn nhân viên phụ trách điều phối & lắp đặt")
        Long staffId,

        String notes
) {}
