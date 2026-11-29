package furniture.model.admin;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

// Mật khẩu mới do quản trị nhập khi đặt lại tài khoản.
public record ResetPasswordRequest(
    @NotBlank(message = "Mật khẩu mới không được để trống")
    @Size(min = 6, message = "Mật khẩu mới tối thiểu 6 ký tự")
    String newPassword
) {}
