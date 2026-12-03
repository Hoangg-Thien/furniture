package furniture.controller;

import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

import furniture.model.AuthResponse;
import furniture.model.LoginRequest;
import furniture.model.RegisterRequest;
import furniture.model.UpdateProfileRequest;
import furniture.service.AuthService;
import furniture.service.AdminSessionService;

// API đăng ký, đăng nhập, hồ sơ và phiên của khách.
@RestController
@RequestMapping("/api/auth")
@CrossOrigin(origins = "*")
public class AuthController {

    private final AuthService authService;
    private final AdminSessionService sessions;

    public AuthController(AuthService authService, AdminSessionService sessions) {
        this.authService = authService;
        this.sessions = sessions;
    }

    // POST /api/auth/register — Kiểm tra dữ liệu rồi tạo tài khoản và hồ sơ khách tương ứng.
    @PostMapping("/register")
    public ResponseEntity<?> register(@RequestBody RegisterRequest req) {
        try {
            AuthResponse response = authService.register(req);
            return ResponseEntity.status(HttpStatus.CREATED).body(response.withAccessToken(sessions.issueToken(response.userId())));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        } catch (Exception ex) {
            ex.printStackTrace();
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Lỗi xử lý đăng ký: " + ex.getMessage()));
        }
    }

    // POST /api/auth/login — Nhận thông tin đăng nhập và trả token khi xác thực thành công.
    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody LoginRequest req) {
        try {
            AuthResponse response = authService.login(req);
            return ResponseEntity.ok(response.withAccessToken(sessions.issueToken(response.userId())));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        } catch (SecurityException ex) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("error", ex.getMessage()));
        } catch (IllegalStateException ex) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", ex.getMessage()));
        } catch (Exception ex) {
            ex.printStackTrace();
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Lỗi xử lý đăng nhập: " + ex.getMessage()));
        }
    }

    // GET /api/auth/me — Ghép thông tin tài khoản, hồ sơ và hạng thành viên để trả về cho giao diện.
    @GetMapping("/me")
    public ResponseEntity<?> getProfile(@RequestParam Long userId) {
        try {
            AuthResponse response = authService.getProfile(userId);
            return ResponseEntity.ok(response);
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", ex.getMessage()));
        } catch (Exception ex) {
            ex.printStackTrace();
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Lỗi tải thông tin cá nhân: " + ex.getMessage()));
        }
    }

    // PUT /api/auth/update/{userId} — Kiểm tra trùng email và xác minh mật khẩu hiện tại nếu khách đổi mật khẩu.
    @PutMapping("/update/{userId}")
    public ResponseEntity<?> updateProfile(@PathVariable Long userId, @RequestBody UpdateProfileRequest req) {
        try {
            AuthResponse response = authService.updateProfile(userId, req);
            return ResponseEntity.ok(response.withAccessToken(sessions.issueToken(response.userId())));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        } catch (SecurityException ex) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("error", ex.getMessage()));
        } catch (Exception ex) {
            ex.printStackTrace();
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Lỗi cập nhật thông tin: " + ex.getMessage()));
        }
    }

    // POST /api/auth/logout — Kết thúc phiên đang được dùng trong Authorization.
    @PostMapping("/logout")
    public Map<String, String> logout(@RequestHeader("Authorization") String authorization) {
        sessions.logout(authorization);
        return Map.of("message", "Đã đăng xuất");
    }

    // GET /api/auth/users — Nhận điều kiện lọc từ giao diện và trả kết quả truy vấn.
    @GetMapping("/users")
    public List<Map<String, Object>> getAllUsers() {
        return authService.getAllUsers();
    }

    // GET /api/auth/customers — Nhận điều kiện lọc từ giao diện và trả kết quả truy vấn.
    @GetMapping("/customers")
    public List<Map<String, Object>> getAllCustomers() {
        return authService.getAllCustomers();
    }
}

