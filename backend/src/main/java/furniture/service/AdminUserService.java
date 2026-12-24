package furniture.service;

import java.time.LocalDateTime;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import furniture.model.admin.CreateUserRequest;
import furniture.model.admin.PageResponse;
import furniture.model.admin.UserSummaryResponse;
import furniture.repository.AdminUserRepository;
import furniture.util.PasswordUtil;

// Quản lý tài khoản ở khu quản trị, gồm trạng thái và đặt lại mật khẩu.
@Service
public class AdminUserService {

    private final AdminUserRepository adminUserRepository;
    private final JdbcTemplate jdbcTemplate;

    public AdminUserService(AdminUserRepository adminUserRepository, JdbcTemplate jdbcTemplate) {
        this.adminUserRepository = adminUserRepository;
        this.jdbcTemplate = jdbcTemplate;
    }

    // Tra tài khoản theo từ khóa, vai trò và trạng thái.
    public PageResponse<UserSummaryResponse> searchUsers(String keyword, String role, Boolean isActive, int page, int size, Map<String, String> adv) {
        return adminUserRepository.searchUsers(keyword, role, isActive, page, size, adv);
    }

    // Kiểm tra tài khoản mới trước khi ghi thông tin đăng nhập.
    @Transactional
    public UserSummaryResponse createUser(CreateUserRequest request) {
        if (request.username() == null || !request.username().trim().matches("[A-Za-z0-9_.]{4,50}")) {
            throw new IllegalArgumentException("Tên đăng nhập 4–50 ký tự, chỉ gồm chữ không dấu, số, dấu _ hoặc dấu chấm");
        }
        if (request.password() == null || request.password().trim().length() < 6) {
            throw new IllegalArgumentException("Mật khẩu tối thiểu phải từ 6 ký tự");
        }

        String username = request.username().trim().toLowerCase();
        if (adminUserRepository.existsByUsername(username)) {
            throw new IllegalArgumentException("Tên đăng nhập '" + username + "' đã tồn tại trong hệ thống");
        }

        String role = request.role() != null ? request.role().trim().toUpperCase() : "STAFF";
        if (!"ADMIN".equals(role) && !"STAFF".equals(role) && !"CUSTOMER".equals(role)) {
            throw new IllegalArgumentException("Vai trò không hợp lệ: " + role);
        }

        String passwordHash = PasswordUtil.hashPassword(request.password().trim());
        Long userId = adminUserRepository.insertUser(username, passwordHash, role, true);

        // Khởi tạo bản ghi tương ứng trong bảng staff / admins / customers nếu cần
        if ("CUSTOMER".equals(role)) {
            jdbcTemplate.update("INSERT INTO public.customers (user_id, full_name, role) VALUES (?, ?, 'CUSTOMER')",
                userId, username);
        } else if ("STAFF".equals(role)) {
            jdbcTemplate.update(
                "INSERT INTO public.staff (user_id, full_name, role) VALUES (?, ?, 'STAFF') ON CONFLICT (user_id) DO NOTHING",
                userId, username);
        } else if ("ADMIN".equals(role)) {
            jdbcTemplate.update(
                "INSERT INTO public.admins (user_id, full_name, role) VALUES (?, ?, 'ADMIN') ON CONFLICT (user_id) DO NOTHING",
                userId, username);
        }

        return new UserSummaryResponse(userId, username, role, true, LocalDateTime.now());
    }

    // Đổi trạng thái tài khoản sau khi kiểm tra các ràng buộc quản trị.
    @Transactional
    public boolean toggleActiveStatus(Long targetUserId, Long currentLoggedInUserId) {
        if (targetUserId == null) {
            throw new IllegalArgumentException("ID tài khoản không hợp lệ");
        }

        if (currentLoggedInUserId != null && targetUserId.equals(currentLoggedInUserId)) {
            throw new IllegalArgumentException("Không được phép tự vô hiệu hóa tài khoản của chính mình!");
        }

        Map<String, Object> user = adminUserRepository.findById(targetUserId)
                .orElseThrow(() -> new IllegalArgumentException("Không tìm thấy người dùng với ID: " + targetUserId));

        Object activeObj = user.get("is_active");
        boolean currentStatus = activeObj != null && Boolean.TRUE.equals(activeObj);
        boolean newStatus = !currentStatus;

        adminUserRepository.updateActiveStatus(targetUserId, newStatus);
        return newStatus;
    }

    // Băm mật khẩu mới trước khi ghi xuống cơ sở dữ liệu.
    @Transactional
    public void resetPassword(Long userId, String newPassword) {
        if (userId == null) {
            throw new IllegalArgumentException("ID tài khoản không hợp lệ");
        }
        if (newPassword == null || newPassword.trim().length() < 6) {
            throw new IllegalArgumentException("Mật khẩu mới phải có tối thiểu 6 ký tự");
        }

        adminUserRepository.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("Tài khoản không tồn tại với ID: " + userId));

        String hashed = PasswordUtil.hashPassword(newPassword.trim());
        adminUserRepository.updatePassword(userId, hashed);
        jdbcTemplate.update("DELETE FROM public.admin_sessions WHERE user_id = ?", userId);
    }
}
