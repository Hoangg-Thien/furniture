package furniture.model;

// Thông tin hồ sơ cần cập nhật và dữ liệu xác nhận khi đổi mật khẩu.
public record UpdateProfileRequest(
        String fullName,
        String email,
        String phone,
        String address,
        String currentPassword,
        String newPassword) {
}

