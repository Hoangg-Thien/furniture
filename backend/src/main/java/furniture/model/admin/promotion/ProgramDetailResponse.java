package furniture.model.admin.promotion;

import java.util.List;

// Chi tiết chương trình cùng các mức giảm và voucher liên quan.
public record ProgramDetailResponse(
        ProgramResponse program,
        List<ProductDiscountDto> productDiscounts,
        List<OrderDiscountDto> orderDiscounts,
        List<VoucherDto> vouchers
) {}
