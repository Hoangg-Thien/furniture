package furniture.model.admin.product;

import java.math.BigDecimal;
import java.time.LocalDateTime;

// Dữ liệu tóm tắt để render một hàng trong bảng sản phẩm.
public record ProductSummaryDto(
        Long id,
        String name,
        Long categoryId,
        String categoryName,
        String unit,
        BigDecimal sellingPrice,
        String imageUrl,
        Integer quantity,
        Boolean isActive,
        LocalDateTime createdAt
) {
}
