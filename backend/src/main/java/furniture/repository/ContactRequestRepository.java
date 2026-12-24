package furniture.repository;

import furniture.util.AdvancedSearch;

import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.sql.Types;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Repository;

import furniture.model.contact.ContactRequestDto;

// Truy vấn JDBC cho bảng yêu cầu liên hệ khách hàng.
@Repository
public class ContactRequestRepository {

    // Ô tìm kiếm nâng cao của trang (tham số adv_*) → biểu thức SQL cố định.
    private static final Map<String, AdvancedSearch.Field> ADV_FIELDS = Map.of(
            "adv_name", AdvancedSearch.text("cr.full_name"),
            "adv_email", AdvancedSearch.text("cr.email"),
            "adv_phone", AdvancedSearch.text("cr.phone"),
            "adv_message", AdvancedSearch.text("cr.message"),
            "adv_createdFrom", AdvancedSearch.from("cr.created_at"),
            "adv_createdTo", AdvancedSearch.to("cr.created_at"));

    private final JdbcTemplate jdbc;

    public ContactRequestRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    // Lưu yêu cầu liên hệ mới từ khách và trả về ID vừa tạo.
    public Long insert(Long customerId, String fullName, String email, String phone, String message) {
        KeyHolder keyHolder = new GeneratedKeyHolder();
        jdbc.update(connection -> {
            PreparedStatement ps = connection.prepareStatement(
                    """
                    INSERT INTO public.contact_requests (customer_id, full_name, email, phone, message, status)
                    VALUES (?, ?, ?, ?, ?, 'PENDING')
                    """,
                    new String[] { "id" });
            if (customerId != null && customerId > 0) {
                ps.setLong(1, customerId);
            } else {
                ps.setNull(1, Types.BIGINT);
            }
            ps.setString(2, fullName);
            if (email != null && !email.isEmpty()) {
                ps.setString(3, email);
            } else {
                ps.setNull(3, Types.VARCHAR);
            }
            ps.setString(4, phone);
            ps.setString(5, message);
            return ps;
        }, keyHolder);

        Number generatedId = keyHolder.getKey();
        if (generatedId == null && keyHolder.getKeys() != null && keyHolder.getKeys().containsKey("id")) {
            generatedId = (Number) keyHolder.getKeys().get("id");
        }
        return generatedId != null ? generatedId.longValue() : null;
    }

    // Đọc danh sách yêu cầu liên hệ có lọc theo trạng thái và từ khóa tìm kiếm.
    public List<ContactRequestDto> findAll(String status, String search, int limit, Map<String, String> adv) {
        StringBuilder sql = new StringBuilder("""
                SELECT cr.id, cr.customer_id, cr.full_name, cr.email, cr.phone, cr.message,
                       cr.status, cr.admin_note, cr.handled_by, u.username AS handled_by_username,
                       cr.handled_at, cr.created_at
                FROM public.contact_requests cr
                LEFT JOIN public.users u ON u.id = cr.handled_by
                WHERE 1 = 1
                """);
        List<Object> params = new ArrayList<>();
        if (status != null && !status.isBlank() && !"ALL".equalsIgnoreCase(status)) {
            sql.append(" AND cr.status = ?");
            params.add(status.trim().toUpperCase());
        }
        if (search != null && !search.isBlank()) {
            String pattern = "%" + search.trim().toLowerCase() + "%";
            sql.append("""
                     AND (LOWER(cr.full_name) LIKE ?
                          OR LOWER(COALESCE(cr.email, '')) LIKE ?
                          OR LOWER(cr.phone) LIKE ?
                          OR LOWER(cr.message) LIKE ?)
                    """);
            params.add(pattern);
            params.add(pattern);
            params.add(pattern);
            params.add(pattern);
        }
        AdvancedSearch.append(sql, params, adv, ADV_FIELDS);
        sql.append("""
                 ORDER BY CASE cr.status WHEN 'PENDING' THEN 0 WHEN 'IN_PROGRESS' THEN 1 ELSE 2 END,
                          cr.id DESC
                """);
        if (limit > 0) {
            sql.append(" LIMIT ?");
            params.add(limit);
        }
        return jdbc.query(sql.toString(), this::mapRow, params.toArray());
    }

    // Lấy các yêu cầu liên hệ của riêng khách hàng đã đăng nhập để hiển thị ở chuông thông báo.
    public List<ContactRequestDto> findByCustomerId(Long customerId) {
        return jdbc.query("""
                SELECT cr.id, cr.customer_id, cr.full_name, cr.email, cr.phone, cr.message,
                       cr.status, cr.admin_note, cr.handled_by, u.username AS handled_by_username,
                       cr.handled_at, cr.created_at
                FROM public.contact_requests cr
                LEFT JOIN public.users u ON u.id = cr.handled_by
                WHERE cr.customer_id = ?
                ORDER BY cr.id DESC
                LIMIT 20
                """, this::mapRow, customerId);
    }

    // Tra một yêu cầu liên hệ cụ thể theo ID.
    public ContactRequestDto findById(Long id) {
        List<ContactRequestDto> rows = jdbc.query("""
                SELECT cr.id, cr.customer_id, cr.full_name, cr.email, cr.phone, cr.message,
                       cr.status, cr.admin_note, cr.handled_by, u.username AS handled_by_username,
                       cr.handled_at, cr.created_at
                FROM public.contact_requests cr
                LEFT JOIN public.users u ON u.id = cr.handled_by
                WHERE cr.id = ?
                """, this::mapRow, id);
        return rows.isEmpty() ? null : rows.get(0);
    }

    // Cập nhật trạng thái xử lý, ghi chú và người xử lý cho yêu cầu liên hệ.
    public int updateStatusAndNote(Long id, String status, String adminNote, Long handledBy) {
        return jdbc.update("""
                UPDATE public.contact_requests
                SET status = ?, admin_note = ?, handled_by = ?, handled_at = CURRENT_TIMESTAMP
                WHERE id = ?
                """, status, adminNote, handledBy, id);
    }

    // Đếm số lượng yêu cầu theo từng trạng thái cho bộ lọc quản trị.
    public Map<String, Long> countByStatus() {
        Map<String, Long> counts = new LinkedHashMap<>();
        counts.put("ALL", 0L);
        counts.put("PENDING", 0L);
        counts.put("IN_PROGRESS", 0L);
        counts.put("RESOLVED", 0L);
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT status, COUNT(*) AS cnt
                FROM public.contact_requests
                GROUP BY status
                """);
        long total = 0L;
        for (Map<String, Object> row : rows) {
            String key = String.valueOf(row.get("status"));
            long count = ((Number) row.get("cnt")).longValue();
            counts.put(key, count);
            total += count;
        }
        counts.put("ALL", total);
        return counts;
    }

    private ContactRequestDto mapRow(ResultSet rs, int rowNum) throws SQLException {
        Timestamp handledTs = rs.getTimestamp("handled_at");
        Timestamp createdTs = rs.getTimestamp("created_at");
        Instant handledAt = handledTs != null ? handledTs.toInstant() : null;
        Instant createdAt = createdTs != null ? createdTs.toInstant() : null;
        return new ContactRequestDto(
                rs.getLong("id"),
                rs.getObject("customer_id", Long.class),
                rs.getString("full_name"),
                rs.getString("email"),
                rs.getString("phone"),
                rs.getString("message"),
                rs.getString("status"),
                rs.getString("admin_note"),
                rs.getObject("handled_by", Long.class),
                rs.getString("handled_by_username"),
                handledAt,
                createdAt
        );
    }
}
