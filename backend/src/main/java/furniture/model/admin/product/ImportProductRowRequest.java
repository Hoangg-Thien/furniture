package furniture.model.admin.product;

import java.math.BigDecimal;

// Một dòng dữ liệu sản phẩm được gửi lên từ bước nhập Excel hàng loạt.
public record ImportProductRowRequest(
        Integer rowNumber,
        String name,
        Long categoryId,
        String categoryName,
        String unit,
        BigDecimal sellingPrice,
        Integer quantity,
        String description,
        String imageUrl,
        Boolean isActive,
        String sku,
        String brand,
        String origin,
        String material,
        String dimensions,
        BigDecimal weightKg,
        String color,
        Integer warrantyMonths,
        String careInstructions,
        String detailedDescription
) {
}
