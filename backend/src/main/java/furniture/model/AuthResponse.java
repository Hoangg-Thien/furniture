package furniture.model;

// Kết quả xác thực chứa định danh, hồ sơ và thông tin phiên trả cho client.
public record AuthResponse(
        Long userId,
        Long customerId,
        String username,
        String fullName,
        String email,
        String phone,
        String address,
        String role,
        String message,
        String accessToken,
        String customerTier,
        CustomerTierProgress tierProgress) {
    // Bổ sung token phiên vào phản hồi đã xác thực.
    public AuthResponse withAccessToken(String token) {
        return new AuthResponse(userId, customerId, username, fullName, email, phone, address, role, message, token, customerTier, tierProgress);
    }
}

