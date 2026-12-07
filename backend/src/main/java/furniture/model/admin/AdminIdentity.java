package furniture.model.admin;

// Định danh máy chủ đọc từ phiên để kiểm tra quyền thao tác.
public record AdminIdentity(Long userId, Long staffId, String role, String staffType, Long customerId) {
    public static final String ATTRIBUTE = "adminIdentity";
}
