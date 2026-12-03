package furniture.model;

// Dữ liệu ảnh sản phẩm trả về cho cửa hàng.
public record ProductImageDto(
        Long id,
        Long productId,
        String imageUrl,
        Boolean isPrimary,
        Integer displayOrder) {
}
