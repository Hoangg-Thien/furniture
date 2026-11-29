package furniture.model;

// Thông tin đăng nhập nhận từ form khách hoặc quản trị.
public record LoginRequest(
        String username,
        String password) {
}

