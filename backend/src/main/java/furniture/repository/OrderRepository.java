package furniture.repository;

import java.math.BigDecimal;
import java.sql.PreparedStatement;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Repository;

import furniture.model.OrderItemDto;
import jakarta.annotation.PostConstruct;
// SQL báo giá, lưu đơn, cập nhật tồn và truy vấn lịch sử đơn của khách.
@Repository
public class OrderRepository {

    private final JdbcTemplate jdbcTemplate;

    public OrderRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    @PostConstruct
    public void syncOrderTimezoneAndFixes() {
        try {
            jdbcTemplate.execute("ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_method VARCHAR(50) DEFAULT 'COD'");
        } catch (Exception ex) {
            System.err.println("Notice: Could not alter table add payment_method: " + ex.getMessage());
        }
        try {
            jdbcTemplate.execute("ALTER TABLE public.orders ALTER COLUMN order_date TYPE TIMESTAMP(0)");
        } catch (Exception ex) {
            System.err.println("Notice: Could not alter order_date type to TIMESTAMP(0): " + ex.getMessage());
        }
        try {
            jdbcTemplate.execute("ALTER TABLE public.orders ALTER COLUMN order_date SET DEFAULT (date_trunc('second', CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh'))");
        } catch (Exception ex) {
            System.err.println("Notice: Could not alter default order_date: " + ex.getMessage());
        }
        try {
            jdbcTemplate.execute("UPDATE public.orders SET order_date = date_trunc('second', order_date)");
            jdbcTemplate.execute("UPDATE public.orders SET order_date = '2026-10-13 13:45:14' WHERE id = 23 AND order_date < '2026-10-13 10:00:00'");
            jdbcTemplate.execute("UPDATE public.orders SET order_date = '2026-10-12 16:47:52' WHERE id = 22 AND order_date < '2026-10-12 12:00:00'");
            jdbcTemplate.execute("UPDATE public.orders SET order_date = '2026-10-12 16:46:58' WHERE id = 21 AND order_date < '2026-10-12 12:00:00'");
        } catch (Exception ex) {
            System.err.println("Notice: Could not update old orders date: " + ex.getMessage());
        }

        try {
            jdbcTemplate.execute("""
                    UPDATE public.orders o
                    SET total_amount = (
                        SELECT COALESCE(SUM(oi.amount), 0) - COALESCE(o.discount_amount, 0)
                        FROM public.order_items oi
                        WHERE oi.order_id = o.id
                    )
                    WHERE o.voucher_id IS NOT NULL 
                      AND o.discount_amount > 0
                      AND o.total_amount < (
                        SELECT COALESCE(SUM(oi.amount), 0) - COALESCE(o.discount_amount, 0)
                        FROM public.order_items oi
                        WHERE oi.order_id = o.id
                      )
                    """);
        } catch (Exception ex) {
            System.err.println("Notice: Could not correct double discount orders: " + ex.getMessage());
        }
    }

    // Tra hồ sơ khách liên kết với tài khoản trước khi gắn khách vào đơn.
    public Long findCustomerIdByUserId(Long userId) {
        if (userId == null || userId <= 0) return null;
        List<Long> ids = jdbcTemplate.query(
                "SELECT id FROM public.customers WHERE user_id = ? LIMIT 1",
                (rs, rowNum) -> rs.getLong("id"),
                userId);
        return ids.isEmpty() ? null : ids.get(0);
    }

    public Long findFirstCustomerId() {
        List<Long> ids = jdbcTemplate.query(
                "SELECT id FROM public.customers ORDER BY id ASC LIMIT 1",
                (rs, rowNum) -> rs.getLong("id"));
        return ids.isEmpty() ? null : ids.get(0);
    }

    public void updateCustomerContact(Long customerId, String phone, String address) {
        if (phone != null && !phone.trim().isEmpty()) {
            jdbcTemplate.update(
                    "UPDATE public.customers SET phone = ?, address = CASE WHEN ? <> '' THEN ? ELSE address END WHERE id = ?",
                    phone.trim(), address, address, customerId);
        }
    }

    // Tạo hồ sơ riêng để gắn cho đơn của khách chưa đăng nhập.
    public Long insertGuestCustomer(String fullName, String phone, String address) {
        KeyHolder keyHolder = new GeneratedKeyHolder();
        jdbcTemplate.update(connection -> {
            PreparedStatement ps = connection.prepareStatement(
                    "INSERT INTO public.customers (full_name, phone, address) VALUES (?, ?, ?)", new String[] { "id" });
            ps.setString(1, fullName);
            ps.setString(2, phone);
            ps.setString(3, address);
            return ps;
        }, keyHolder);
        if (keyHolder.getKey() == null) throw new IllegalStateException("Không thể lưu thông tin khách hàng");
        return keyHolder.getKey().longValue();
    }

    // Đọc selling_price trong DB sau bước cập nhật tồn của lần đặt.
    public BigDecimal findProductPrice(Long productId) {
        return jdbcTemplate.queryForObject("SELECT selling_price FROM public.products WHERE id = ?", BigDecimal.class, productId);
    }

    // Tên sản phẩm cho thông báo lỗi; null nếu sản phẩm không còn.
    public String findProductName(Long productId) {
        List<String> names = jdbcTemplate.queryForList("SELECT name FROM public.products WHERE id = ?", String.class, productId);
        return names.isEmpty() ? null : names.get(0);
    }

    // Khóa bản ghi voucher theo ID rồi đọc mã để kiểm tra.
    public String findVoucherCode(Long voucherId) throws IllegalArgumentException {
        List<String> codes = jdbcTemplate.query("SELECT code FROM public.vouchers WHERE id = ? FOR UPDATE", (rs, row) -> rs.getString("code"), voucherId);
        if (codes.isEmpty()) throw new IllegalArgumentException("Voucher không tồn tại");
        return codes.get(0);
    }

    // Đăng ký khóa đặt hàng duy nhất để các lần gửi lại không tạo hai đơn.
    public boolean claimCheckout(String keyHash, String requestHash) {
        return jdbcTemplate.update("""
                INSERT INTO public.order_checkout_attempts (key_hash, request_hash) VALUES (?, ?)
                ON CONFLICT DO NOTHING
                """, keyHash, requestHash) == 1;
    }

    // Chỉ trả phản hồi đã lưu khi hash của yêu cầu cũng trùng.
    public String checkoutResponse(String keyHash, String requestHash) {
        return jdbcTemplate.query("SELECT response FROM public.order_checkout_attempts WHERE key_hash = ? AND request_hash = ?",
                rs -> rs.next() ? rs.getString(1) : null, keyHash, requestHash);
    }

    // Ghi kết quả của lần đặt để trả lại nếu client thử lại.
    public void saveCheckoutResponse(String keyHash, String response) {
        jdbcTemplate.update("UPDATE public.order_checkout_attempts SET response = ? WHERE key_hash = ?", response, keyHash);
    }

    // Lưu mã băm dùng khi kiểm tra quyền xem và hủy đơn vãng lai.
    public void saveGuestToken(Long orderId, String tokenHash) {
        jdbcTemplate.update("UPDATE public.orders SET guest_token_hash = ? WHERE id = ?", tokenHash, orderId);
    }

    // Ghi bản ghi tổng và thông tin người nhận ở bảng orders.
    public Long insertOrder(Long customerId, BigDecimal finalTotal, Long voucherId, BigDecimal discount, String shippingAddress,
            String fullName, String phone, String discountLabel, String paymentMethod) {
        KeyHolder keyHolder = new GeneratedKeyHolder();
        String pMethod = (paymentMethod != null && !paymentMethod.trim().isEmpty()) ? paymentMethod.trim().toUpperCase() : "COD";
        jdbcTemplate.update(connection -> {
            PreparedStatement ps = connection.prepareStatement(
                    "INSERT INTO public.orders (customer_id, order_date, status, total_amount, voucher_id, discount_amount, shipping_address, stock_deducted, recipient_name, recipient_phone, discount_label, payment_method) " +
                            "VALUES (?, date_trunc('second', CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR), 'PENDING', ?, ?, ?, ?, TRUE, ?, ?, ?, ?)",
                    new String[] { "id" });
            ps.setLong(1, customerId);
            ps.setBigDecimal(2, finalTotal);
            if (voucherId != null && voucherId > 0) {
                ps.setLong(3, voucherId);
            } else {
                ps.setNull(3, java.sql.Types.BIGINT);
            }
            ps.setBigDecimal(4, discount != null ? discount : BigDecimal.ZERO);
            ps.setString(5, shippingAddress);
            ps.setString(6, fullName);
            ps.setString(7, phone);
            ps.setString(8, discountLabel);
            ps.setString(9, pMethod);
            return ps;
        }, keyHolder);

        Number generatedId = keyHolder.getKey();
        if (generatedId == null && keyHolder.getKeys() != null && keyHolder.getKeys().containsKey("id")) {
            generatedId = (Number) keyHolder.getKeys().get("id");
        }
        return generatedId != null ? generatedId.longValue() : null;
    }

    public Long insertOrder(Long customerId, BigDecimal finalTotal, Long voucherId, BigDecimal discount, String shippingAddress,
            String fullName, String phone, String discountLabel) {
        return insertOrder(customerId, finalTotal, voucherId, discount, shippingAddress, fullName, phone, discountLabel, "COD");
    }

    public Long insertOrder(Long customerId, BigDecimal finalTotal, Long voucherId, BigDecimal discount, String shippingAddress, String paymentMethod) {
        return insertOrder(customerId, finalTotal, voucherId, discount, shippingAddress, null, null, null, paymentMethod);
    }

    public Long insertOrder(Long customerId, BigDecimal finalTotal, Long voucherId, BigDecimal discount, String shippingAddress) {
        return insertOrder(customerId, finalTotal, voucherId, discount, shippingAddress, null, null, null, "COD");
    }

    // Đọc giá để báo giá khi sản phẩm còn đang bán và đủ tồn.
    public BigDecimal findAvailableProductPrice(Long productId, int quantity) throws IllegalArgumentException {
        var prices = jdbcTemplate.queryForList("""
                SELECT selling_price FROM public.products WHERE id = ?
                  AND quantity >= ? AND COALESCE(is_active, TRUE) = TRUE
                """, BigDecimal.class, productId, quantity);
        if (prices.isEmpty()) throw new IllegalArgumentException("Sản phẩm không đủ tồn kho hoặc đã ngừng bán. Vui lòng cập nhật giỏ hàng.");
        return prices.get(0);
    }

    // Truy vấn các ứng viên ưu đãi theo sản phẩm hoặc giá trị giỏ.
    public List<Map<String, Object>> findBestPromotion(List<OrderItemDto> items, BigDecimal subtotal) {
        return findBestPromotion(items, subtotal, false);
    }

    // Truy vấn các ứng viên ưu đãi theo sản phẩm hoặc giá trị giỏ.
    public List<Map<String, Object>> findBestPromotion(List<OrderItemDto> items, BigDecimal subtotal, boolean productOnly) {
        String values = items.stream().map(item -> "(CAST(? AS BIGINT), CAST(? AS INTEGER), CAST(? AS NUMERIC))")
                .collect(Collectors.joining(","));
        List<Object> params = new ArrayList<>();
        for (var item : items) {
            params.add(item.productId());
            params.add(item.quantity());
            params.add(item.unitPrice());
        }
        params.add(subtotal);
        params.add(productOnly);
        params.add(subtotal);
        return jdbcTemplate.queryForList("""
                WITH lines(product_id, quantity, unit_price) AS (VALUES %s), candidates AS (
                    SELECT pp.name AS discount_label, pp.id AS program_id, 'PRODUCT' AS promotion_type,
                           SUM(ROUND(l.unit_price * l.quantity * pd.discount_percent / 100, 0)) AS discount_amount
                    FROM lines l JOIN public.product_discounts pd ON pd.product_id = l.product_id
                    JOIN public.promotion_programs pp ON pp.id = pd.promotion_program_id
                    WHERE pp.status = 'ACTIVE' AND CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP) BETWEEN pp.start_date AND pp.end_date
                      AND CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP) BETWEEN pd.start_date AND pd.end_date
                    GROUP BY pp.id, pp.name
                    UNION ALL
                    SELECT pp.name AS discount_label, pp.id AS program_id, 'ORDER' AS promotion_type, ROUND(? * od.discount_percent / 100, 0) AS discount_amount
                    FROM public.order_discounts od JOIN public.promotion_programs pp ON pp.id = od.promotion_program_id
                    WHERE ? = FALSE AND pp.status = 'ACTIVE' AND CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP) BETWEEN pp.start_date AND pp.end_date
                      AND CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP) BETWEEN od.start_date AND od.end_date AND od.minimum_amount <= ?
                ) SELECT discount_label, discount_amount, promotion_type, program_id FROM candidates
                WHERE discount_amount > 0 ORDER BY discount_amount DESC, discount_label, promotion_type LIMIT 1
                """.formatted(values), params.toArray());
    }

    // Tính ưu đãi sản phẩm theo từng dòng giỏ để đưa vào báo giá.
    public List<furniture.model.OrderItemDiscount> findProductDiscountLines(List<OrderItemDto> items) {
        var rates = jdbcTemplate.queryForList("""
                SELECT pd.product_id, MAX(pd.discount_percent) AS discount_percent
                FROM public.product_discounts pd JOIN public.promotion_programs pp ON pp.id = pd.promotion_program_id
                WHERE pp.status = 'ACTIVE' AND CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP) BETWEEN pp.start_date AND pp.end_date
                  AND CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP) BETWEEN pd.start_date AND pd.end_date
                GROUP BY pd.product_id
                """);
        var result = new ArrayList<furniture.model.OrderItemDiscount>();
        for (var item : items) {
            BigDecimal percent = rates.stream().filter(row -> item.productId().equals(((Number) row.get("product_id")).longValue()))
                    .map(row -> (BigDecimal) row.get("discount_percent")).max(BigDecimal::compareTo).orElse(BigDecimal.ZERO);
            BigDecimal amount = item.unitPrice().multiply(BigDecimal.valueOf(item.quantity()));
            BigDecimal discount = item.unitPrice().multiply(percent).divide(BigDecimal.valueOf(100), 0, java.math.RoundingMode.HALF_UP)
                    .multiply(BigDecimal.valueOf(item.quantity())).max(BigDecimal.ZERO).min(amount);
            if (discount.signum() > 0) result.add(new furniture.model.OrderItemDiscount(item.productId(), amount, discount, amount.subtract(discount), "Ưu đãi sản phẩm"));
        }
        return result;
    }

    // Chỉ tăng lượt dùng khi voucher vẫn còn hợp lệ và còn lượt.
    public void incrementVoucherUsedQuantity(Long voucherId) throws IllegalArgumentException {
        if (voucherId != null && voucherId > 0) {
            int updated = jdbcTemplate.update("""
                    UPDATE public.vouchers SET used_quantity = used_quantity + 1
                    WHERE id = ? AND is_deleted = FALSE AND used_quantity < quantity AND status = 'ACTIVE'
                      AND start_date <= CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP) AND end_date >= CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP)
                      AND EXISTS (SELECT 1 FROM public.promotion_programs pp
                          WHERE pp.id = promotion_program_id AND pp.status = 'ACTIVE'
                            AND pp.start_date <= CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP) AND pp.end_date >= CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP))
                    """, voucherId);
            if (updated != 1) {
                throw new IllegalArgumentException("Voucher không còn hiệu lực hoặc đã hết lượt dùng. Vui lòng chọn lại.");
            }
        }
    }

    // Ghi sản phẩm, số lượng, đơn giá đã chốt và thành tiền vào order_items.
    public void insertOrderItem(Long orderId, Long productId, Integer quantity, BigDecimal unitPrice, BigDecimal amount) {
        jdbcTemplate.update(
                "INSERT INTO public.order_items (order_id, product_id, quantity, unit_price, amount) " +
                        "VALUES (?, ?, ?, ?, ?)",
                orderId, productId, quantity, unitPrice, amount);
    }

    // Đọc các đơn của một khách để dựng lịch sử mua hàng.
    public List<Map<String, Object>> findOrders(Long customerId) {
        String sql = """
                SELECT o.id, o.customer_id, to_char(o.order_date, 'YYYY-MM-DD HH24:MI:SS') AS order_date,
                       o.status, o.total_amount, o.discount_amount, o.discount_label, o.cancel_reason, o.voucher_id, v.code AS voucher_code,
                       to_char(o.approved_at, 'YYYY-MM-DD"T"HH24:MI:SS') || '+07:00' AS approved_at,
                       COALESCE(o.recipient_name, c.full_name, 'Khách hàng') AS full_name,
                       COALESCE(o.recipient_phone, c.phone, '') AS phone,
                       COALESCE(o.shipping_address, c.address, '') AS address,
                       COALESCE(o.payment_method, 'COD') AS payment_method
                FROM public.orders o
                LEFT JOIN public.customers c ON c.id = o.customer_id
                LEFT JOIN public.vouchers v ON v.id = o.voucher_id
                """ + (customerId != null ? " WHERE o.customer_id = ? " : "") + """
                ORDER BY o.id DESC
                """;

        return (customerId != null)
                ? jdbcTemplate.queryForList(sql, customerId)
                : jdbcTemplate.queryForList(sql);
    }

    // Lấy dòng sản phẩm của nhiều đơn trong một truy vấn.
    public List<Map<String, Object>> findOrderItemsByOrderIds(List<Long> orderIds) {
        if (orderIds == null || orderIds.isEmpty()) return Collections.emptyList();
        String inSql = orderIds.stream().map(String::valueOf).collect(Collectors.joining(","));
        String itemsSql = "SELECT oi.order_id, oi.product_id, p.name AS product_name, p.image_url, " +
                "p.unit, c.name AS category_name, oi.quantity, oi.unit_price, oi.amount " +
                "FROM public.order_items oi " +
                "LEFT JOIN public.products p ON p.id = oi.product_id " +
                "LEFT JOIN public.categories c ON c.id = p.category_id " +
                "WHERE oi.order_id IN (" + inSql + ") " +
                "ORDER BY oi.order_id DESC, oi.product_id ASC";
        return jdbcTemplate.queryForList(itemsSql);
    }

    // Đọc đơn cùng thông tin giao hàng và dữ liệu liên quan để hiển thị.
    public List<Map<String, Object>> findOrderById(Long id) {
        return jdbcTemplate.queryForList("""
                SELECT o.id, o.customer_id, to_char(o.order_date, 'YYYY-MM-DD HH24:MI:SS') AS order_date,
                       o.status, o.total_amount, o.discount_amount, o.discount_label, o.cancel_reason, o.voucher_id, v.code AS voucher_code,
                       to_char(o.approved_at, 'YYYY-MM-DD"T"HH24:MI:SS') || '+07:00' AS approved_at,
                       COALESCE(o.recipient_name, c.full_name, 'Khách hàng') AS full_name,
                       COALESCE(o.recipient_phone, c.phone, '') AS phone,
                       COALESCE(o.shipping_address, c.address, '') AS address,
                       COALESCE(o.payment_method, 'COD') AS payment_method
                FROM public.orders o
                LEFT JOIN public.customers c ON c.id = o.customer_id
                LEFT JOIN public.vouchers v ON v.id = o.voucher_id
                WHERE o.id = ?
                """, id);
    }

    // Lấy các dòng sản phẩm thuộc đúng một đơn.
    public List<Map<String, Object>> findOrderItemsByOrderId(Long orderId) {
        return jdbcTemplate.queryForList("""
                SELECT oi.product_id, p.name AS product_name, p.image_url,
                       p.unit, c.name AS category_name,
                       oi.quantity, oi.unit_price, oi.amount
                FROM public.order_items oi
                LEFT JOIN public.products p ON p.id = oi.product_id
                LEFT JOIN public.categories c ON c.id = p.category_id
                WHERE oi.order_id = ?
                ORDER BY oi.product_id ASC
                """, orderId);
    }

    // Chỉ đổi sang CANCELLED nếu trạng thái hiện tại vẫn là PENDING.
    public int cancelOrder(Long id) {
        return jdbcTemplate.update(
                "UPDATE public.orders SET status = 'CANCELLED' WHERE id = ? AND status = 'PENDING'",
                id);
    }

    // Trừ tồn bằng một UPDATE có điều kiện đủ hàng và đang bán.
    public boolean deductProductStock(Long productId, int quantity) {
        return jdbcTemplate.update("""
                UPDATE public.products SET quantity = quantity - ?
                WHERE id = ? AND quantity >= ? AND COALESCE(is_active, TRUE) = TRUE
                """, quantity, productId, quantity) == 1;
    }

    // Cộng lại tồn cho các sản phẩm thuộc đơn đã từng trừ kho.
    public void restoreOrderStock(Long orderId) {
        jdbcTemplate.update("""
                UPDATE public.products p SET quantity = quantity +
                    (SELECT oi.quantity FROM public.order_items oi WHERE oi.order_id = ? AND oi.product_id = p.id)
                WHERE p.id IN (SELECT product_id FROM public.order_items WHERE order_id = ?)
                  AND EXISTS (SELECT 1 FROM public.orders WHERE id = ? AND stock_deducted = TRUE)
                """, orderId, orderId, orderId);
    }

    // Hoàn một lượt cho voucher được gắn trong đơn hủy.
    public void restoreOrderVoucher(Long orderId) {
        jdbcTemplate.update("""
                UPDATE public.vouchers SET used_quantity = used_quantity - 1
                WHERE used_quantity > 0 AND id = (SELECT voucher_id FROM public.orders WHERE id = ?)
                """, orderId);
    }
}

