package furniture.model.admin.promotion;

import java.math.BigDecimal;
import java.time.LocalDateTime;

// Cấu hình giảm giá theo giá trị đơn trả về từ chương trình.
public record OrderDiscountDto(
        Long id,
        Long promotionProgramId,
        BigDecimal minimumAmount,
        BigDecimal discountPercent,
        LocalDateTime startDate,
        LocalDateTime endDate
) {}
