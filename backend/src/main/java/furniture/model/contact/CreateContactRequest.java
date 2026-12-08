package furniture.model.contact;

// Dữ liệu khách hàng gửi yêu cầu liên hệ từ trang cửa hàng.
public record CreateContactRequest(
        String fullName,
        String email,
        String phone,
        String message
) {}
