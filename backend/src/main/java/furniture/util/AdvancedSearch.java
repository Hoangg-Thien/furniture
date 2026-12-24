package furniture.util;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.text.Normalizer;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

// Tìm kiếm nâng cao dùng chung cho các trang quản trị: mỗi ô tìm (tham số adv_*) ứng với một biểu thức SQL cố định
// do repository khai báo. adv_match=any → thỏa một trong các ô (OR), còn lại → thỏa tất cả (AND).
public final class AdvancedSearch {

    public enum Kind { TEXT, MIN, MAX, DATE_FROM, DATE_TO }

    public record Field(String sql, Kind kind) { }

    private AdvancedSearch() { }

    public static Field text(String sql) { return new Field(sql, Kind.TEXT); }
    public static Field min(String sql) { return new Field(sql, Kind.MIN); }
    public static Field max(String sql) { return new Field(sql, Kind.MAX); }
    public static Field from(String sql) { return new Field(sql, Kind.DATE_FROM); }
    public static Field to(String sql) { return new Field(sql, Kind.DATE_TO); }

    private static final String VI_ACCENTED = "àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ";
    private static final String VI_PLAIN = "aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd";

    // Biểu thức SQL: chữ thường, bỏ dấu tiếng Việt của một cột.
    public static String unaccentSql(String column) {
        return "TRANSLATE(LOWER(COALESCE(" + column + ", '')), '" + VI_ACCENTED + "', '" + VI_PLAIN + "')";
    }

    // Bỏ dấu từ khóa phía Java cho khớp với unaccentSql: "Sofa Góc Đỏ" → "sofa goc do".
    public static String unaccent(String text) {
        return Normalizer.normalize(text, Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "")
                .replace('đ', 'd').replace('Đ', 'D')
                .toLowerCase();
    }

    // Thêm " AND (ô1 AND|OR ô2 ...)" vào where. Chỉ biểu thức trong fields được ghép vào SQL; giá trị luôn đi qua tham số ?.
    public static void append(StringBuilder where, List<Object> params, Map<String, String> query, Map<String, Field> fields) {
        if (query == null) return;
        // Gom theo cột: "từ"/"đến" của cùng một cột là một điều kiện khoảng (luôn AND với nhau).
        Map<String, List<String>> byColumn = new LinkedHashMap<>();
        Map<String, List<Object>> valuesByColumn = new LinkedHashMap<>();
        for (Map.Entry<String, Field> entry : new TreeMap<>(fields).entrySet()) {
            String raw = query.get(entry.getKey());
            if (raw == null || raw.isBlank()) continue;
            String value = raw.trim();
            String sql = entry.getValue().sql();
            List<String> parts = byColumn.computeIfAbsent(sql, k -> new ArrayList<>());
            List<Object> values = valuesByColumn.computeIfAbsent(sql, k -> new ArrayList<>());
            try {
                switch (entry.getValue().kind()) {
                    case TEXT -> { parts.add(unaccentSql(sql) + " LIKE ?"); values.add("%" + unaccent(value) + "%"); }
                    case MIN -> { parts.add(sql + " >= ?"); values.add(new BigDecimal(value)); }
                    case MAX -> { parts.add(sql + " <= ?"); values.add(new BigDecimal(value)); }
                    case DATE_FROM -> { parts.add(sql + " >= ?"); values.add(Timestamp.valueOf(LocalDate.parse(value).atStartOfDay())); }
                    case DATE_TO -> { parts.add(sql + " < ?"); values.add(Timestamp.valueOf(LocalDate.parse(value).plusDays(1).atStartOfDay())); }
                }
            } catch (NumberFormatException | DateTimeParseException e) {
                // Không dùng IllegalArgumentException: Spring đổi nó thành lỗi truy cập dữ liệu khi ra khỏi @Repository → thành HTTP 500.
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Giá trị tìm kiếm nâng cao không hợp lệ: " + value);
            }
        }
        if (byColumn.isEmpty()) return;
        List<String> groups = new ArrayList<>();
        for (String column : byColumn.keySet()) {
            groups.add("(" + String.join(" AND ", byColumn.get(column)) + ")");
            params.addAll(valuesByColumn.get(column));
        }
        String join = "any".equalsIgnoreCase(query.get("adv_match")) ? " OR " : " AND ";
        where.append(" AND (").append(String.join(join, groups)).append(") ");
    }
}
