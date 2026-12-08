package furniture.model.contact;

// Dữ liệu quản trị viên cập nhật trạng thái và ghi chú xử lý yêu cầu liên hệ.
public record UpdateContactRequest(
        String status,
        String adminNote
) {}
