package furniture.repository;

import furniture.util.AdvancedSearch;

import java.sql.PreparedStatement;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Repository;

import furniture.model.admin.PageResponse;
import furniture.model.admin.UserSummaryResponse;

// SQL tài khoản dùng trong khu quản trị.
@Repository
public class AdminUserRepository {

    // Ô tìm kiếm nâng cao của trang (tham số adv_*) → biểu thức SQL cố định.
    private static final Map<String, AdvancedSearch.Field> ADV_FIELDS = Map.of(
            "adv_username", AdvancedSearch.text("username"),
            "adv_createdFrom", AdvancedSearch.from("created_at"),
            "adv_createdTo", AdvancedSearch.to("created_at"));

    private final JdbcTemplate jdbcTemplate;

    public AdminUserRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    // Lấy ID được DB sinh sau câu INSERT qua KeyHolder.
    private Long extractId(KeyHolder keyHolder) {
        if (keyHolder.getKeys() != null) {
            for (Map.Entry<String, Object> entry : keyHolder.getKeys().entrySet()) {
                if ("id".equalsIgnoreCase(entry.getKey()) && entry.getValue() instanceof Number num) {
                    return num.longValue();
                }
            }
        }
        try {
            Number key = keyHolder.getKey();
            return key != null ? key.longValue() : null;
        } catch (Exception e) {
            return null;
        }
    }

    // Kiểm tra trùng tên đăng nhập trước khi tạo.
    public boolean existsByUsername(String username) {
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM public.users WHERE LOWER(username) = LOWER(?)",
                Integer.class,
                username != null ? username.trim() : "");
        return count != null && count > 0;
    }

    // Đọc tài khoản theo ID để kiểm tra vai trò và trạng thái.
    public Optional<Map<String, Object>> findById(Long id) {
        List<Map<String, Object>> rows = jdbcTemplate.queryForList(
                "SELECT id, username, role, is_active, created_at FROM public.users WHERE id = ?",
                id);
        if (rows.isEmpty()) {
            return Optional.empty();
        }
        return Optional.of(rows.get(0));
    }

    // Lọc tài khoản theo thông tin tìm kiếm rồi phân trang.
    public PageResponse<UserSummaryResponse> searchUsers(String keyword, String role, Boolean isActive, int page, int size, Map<String, String> adv) {
        StringBuilder whereClause = new StringBuilder(" WHERE 1=1 ");
        List<Object> params = new ArrayList<>();

        if (keyword != null && !keyword.trim().isEmpty()) {
            whereClause.append(" AND LOWER(username) LIKE ? ");
            params.add("%" + keyword.trim().toLowerCase() + "%");
        }

        if (role != null && !role.trim().isEmpty() && !"ALL".equalsIgnoreCase(role.trim())) {
            whereClause.append(" AND role = ? ");
            params.add(role.trim().toUpperCase());
        }

        if (isActive != null) {
            whereClause.append(" AND is_active = ? ");
            params.add(isActive);
        }

        AdvancedSearch.append(whereClause, params, adv, ADV_FIELDS);
        String countSql = "SELECT COUNT(*) FROM public.users " + whereClause;
        Integer totalCount = jdbcTemplate.queryForObject(countSql, Integer.class, params.toArray());
        long totalElements = totalCount != null ? totalCount : 0L;

        int totalPages = size > 0 ? (int) Math.ceil((double) totalElements / size) : 0;
        int offset = Math.max(0, page) * size;

        String selectSql = "SELECT id, username, role, is_active, created_at FROM public.users "
                + whereClause
                + " ORDER BY id DESC LIMIT ? OFFSET ?";

        List<Object> selectParams = new ArrayList<>(params);
        selectParams.add(size);
        selectParams.add(offset);

        List<UserSummaryResponse> content = jdbcTemplate.query(selectSql, (rs, rowNum) -> {
            Long id = rs.getLong("id");
            String username = rs.getString("username");
            String r = rs.getString("role");
            Boolean active = rs.getBoolean("is_active");
            Timestamp ts = rs.getTimestamp("created_at");
            LocalDateTime createdAt = ts != null ? ts.toLocalDateTime() : null;
            return new UserSummaryResponse(id, username, r, active, createdAt);
        }, selectParams.toArray());

        boolean isFirst = page <= 0;
        boolean isLast = totalPages <= 1 || page >= totalPages - 1;

        return new PageResponse<>(content, page, size, totalElements, totalPages, isFirst, isLast);
    }

    // Thêm thông tin đăng nhập, vai trò và mã băm vào bảng users.
    public Long insertUser(String username, String passwordHash, String role, boolean isActive) {
        KeyHolder keyHolder = new GeneratedKeyHolder();
        jdbcTemplate.update(connection -> {
            PreparedStatement ps = connection.prepareStatement(
                    "INSERT INTO public.users (username, password_hash, role, is_active, created_at) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)",
                    new String[] { "id" });
            ps.setString(1, username.trim().toLowerCase());
            ps.setString(2, passwordHash);
            ps.setString(3, role != null ? role.trim().toUpperCase() : "STAFF");
            ps.setBoolean(4, isActive);
            return ps;
        }, keyHolder);
        return extractId(keyHolder);
    }

    // Ghi cờ hoạt động để hệ thống áp dụng khi xác thực.
    public int updateActiveStatus(Long id, boolean isActive) {
        return jdbcTemplate.update("UPDATE public.users SET is_active = ? WHERE id = ?", isActive, id);
    }

    // Lưu mã băm mật khẩu mới cho tài khoản.
    public int updatePassword(Long id, String passwordHash) {
        return jdbcTemplate.update("UPDATE public.users SET password_hash = ? WHERE id = ?", passwordHash, id);
    }
}
