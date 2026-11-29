package furniture.model.admin.category;

// Thông tin danh mục nhận khi thêm hoặc sửa.
public record CategoryRequest(
        String name,
        String description,
        Boolean isActive
) {
    public CategoryRequest(String name, String description) {
        this(name, description, true);
    }
}
