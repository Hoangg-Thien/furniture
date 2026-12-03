package furniture.model.admin.category;

// Dữ liệu danh mục trả về cho màn quản trị.
public record CategoryResponse(
        Long id,
        String name,
        String description,
        Long productCount,
        Boolean isActive
) {
    public CategoryResponse(Long id, String name, String description, Long productCount) {
        this(id, name, description, productCount, true);
    }
}
