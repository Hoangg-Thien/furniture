package furniture.model.admin.product;

// Thông tin một ảnh trong album sản phẩm quản trị.
public record ProductImageDto(
        Long id,
        String imageUrl,
        Boolean isPrimary,
        Integer displayOrder
) {
}
