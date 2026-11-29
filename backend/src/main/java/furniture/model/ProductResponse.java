package furniture.model;

import java.math.BigDecimal;

// Cấu trúc một sản phẩm trong API danh sách cửa hàng.
public record ProductResponse(
        Long id,
        String name,
        String description,
        String category,
        BigDecimal price,
        String imageUrl,
        Integer quantity,
        BigDecimal discountPercent,
        BigDecimal discountedPrice,
        long soldQuantity,
        boolean bestSeller) {
}

