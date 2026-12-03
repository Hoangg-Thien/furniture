package furniture.model;

// Dữ liệu đầu vào để tạo tài khoản và hồ sơ khách.
public record RegisterRequest(
        String username,
        String password,
        String fullName,
        String email,
        String phone,
        String address) {
}

