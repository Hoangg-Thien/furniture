package furniture.model.admin.product;

import java.math.BigDecimal;
import java.util.List;

// Dữ liệu sản phẩm đầy đủ cho màn xem hoặc sửa trong quản trị.
public record ProductDetailDto(
        Long id,
        String name,
        Long categoryId,
        String categoryName,
        String unit,
        BigDecimal sellingPrice,
        String imageUrl,
        Integer quantity,
        Boolean isActive,
        String description,
        List<ProductImageDto> images
) {
}
