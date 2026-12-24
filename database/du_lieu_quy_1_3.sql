-- Bổ sung đơn đã giao (COMPLETED) + hóa đơn PAID cho tháng 1-9/2026 (và 3 đơn bù tháng 10-11) để thống kê 4 quý đều số liệu.
-- Chạy SAU du_lieu_moi.sql. Id lấy từ sequence nên không đụng dữ liệu đang có. Chạy lần 2 sẽ báo lỗi và không thêm gì.
-- Giá lấy theo giá bán hiện tại của sản phẩm; không trừ tồn kho (đơn cũ, tồn hiện tại giữ nguyên).
SET client_encoding = 'UTF8';
BEGIN;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.orders WHERE order_date >= '2026-01-01' AND order_date < '2026-10-01') THEN
    RAISE EXCEPTION 'Đã có đơn hàng quý 1-3/2026, không nạp lại.';
  END IF;
END $$;

-- k = số thứ tự đơn trong file; một đơn có thể có nhiều dòng sản phẩm.
CREATE TEMP TABLE seed (k int, d timestamp, customer_id bigint, staff_id bigint, product_id bigint, qty int) ON COMMIT DROP;
INSERT INTO seed VALUES
	-- Quý 1
	(1,  '2026-01-06 09:15:00', 1,  1, 1,  42), (1,  '2026-01-06 09:15:00', 1,  1, 6,  4),
	(2,  '2026-01-14 14:20:00', 2,  2, 20, 16),
	(3,  '2026-01-22 19:05:00', 3,  3, 19, 20), (3,  '2026-01-22 19:05:00', 3,  3, 18, 1),
	(4,  '2026-02-03 10:40:00', 4,  4, 8,  1), (4,  '2026-02-03 10:40:00', 4,  4, 20, 14),
	(5,  '2026-02-12 16:30:00', 5,  5, 4,  40), (5,  '2026-02-12 16:30:00', 5,  5, 6,  6),
	(6,  '2026-02-25 11:10:00', 6,  1, 13, 2), (6,  '2026-02-25 11:10:00', 6,  1, 12, 2),
	(7,  '2026-03-04 08:50:00', 7,  2, 2,  40), (7,  '2026-03-04 08:50:00', 7,  2, 15, 1),
	(8,  '2026-03-15 15:25:00', 8,  3, 19, 22),
	(9,  '2026-03-27 20:00:00', 9,  4, 20, 18), (9,  '2026-03-27 20:00:00', 9,  4, 9,  1),
	-- Quý 2
	(10, '2026-04-02 09:30:00', 10, 5, 1,  22), (10, '2026-04-02 09:30:00', 10, 5, 17, 2),
	(11, '2026-04-11 13:45:00', 11, 6, 20, 26),
	(12, '2026-04-23 18:15:00', 12, 7, 19, 22), (12, '2026-04-23 18:15:00', 12, 7, 14, 1),
	(13, '2026-05-05 10:05:00', 13, 1, 4,  42), (13, '2026-05-05 10:05:00', 13, 1, 6,  6),
	(14, '2026-05-14 16:50:00', 14, 2, 2,  43),
	(15, '2026-05-26 11:35:00', 15, 3, 10, 1), (15, '2026-05-26 11:35:00', 15, 3, 11, 1), (15, '2026-05-26 11:35:00', 15, 3, 20, 26),
	(16, '2026-06-03 09:00:00', 16, 4, 5,  1), (16, '2026-06-03 09:00:00', 16, 4, 7,  4),
	(17, '2026-06-16 14:10:00', 17, 5, 19, 23), (17, '2026-06-16 14:10:00', 17, 5, 18, 1),
	(18, '2026-06-28 19:40:00', 18, 6, 1,  23), (18, '2026-06-28 19:40:00', 18, 6, 3,  1),
	-- Quý 3
	(19, '2026-07-04 10:20:00', 19, 7, 20, 20), (19, '2026-07-04 10:20:00', 19, 7, 8,  1),
	(20, '2026-07-12 15:00:00', 20, 8, 19, 24),
	(21, '2026-07-25 09:45:00', 1,  9, 4,  22), (21, '2026-07-25 09:45:00', 1,  9, 6,  6),
	(22, '2026-08-02 11:55:00', 2,  10, 2, 46), (22, '2026-08-02 11:55:00', 2,  10, 15, 1),
	(23, '2026-08-13 17:25:00', 3,  1, 13, 3), (23, '2026-08-13 17:25:00', 3,  1, 12, 3),
	(24, '2026-08-24 20:10:00', 4,  2, 20, 18), (24, '2026-08-24 20:10:00', 4,  2, 9,  1),
	(25, '2026-09-02 08:30:00', 5,  3, 1,  47),
	(26, '2026-09-14 13:15:00', 6,  4, 19, 24), (26, '2026-09-14 13:15:00', 6,  4, 16, 1),
	(27, '2026-09-26 18:45:00', 7,  5, 4,  22), (27, '2026-09-26 18:45:00', 7,  5, 3,  2), (27, '2026-09-26 18:45:00', 7,  5, 20, 18),
	-- Quý 4: bù thêm cho Sofa Milan, Sofa Oslo, Bàn Nordic (đơn thật quý 4 chỉ ~10 món)
	(28, '2026-10-08 10:00:00', 8,  6, 1,  20), (28, '2026-10-08 10:00:00', 8,  6, 4,  18),
	(29, '2026-10-21 15:30:00', 9,  7, 2,  20), (29, '2026-10-21 15:30:00', 9,  7, 1,  20),
	(30, '2026-11-14 11:20:00', 10, 8, 2,  18), (30, '2026-11-14 11:20:00', 10, 8, 4,  20);

CREATE TEMP TABLE seed_ids ON COMMIT DROP AS
SELECT k, nextval('public.orders_id_seq') AS order_id FROM (SELECT DISTINCT k FROM seed ORDER BY k) s;

INSERT INTO public.orders (id, customer_id, staff_id, order_date, status, total_amount, voucher_id, discount_amount,
  payment_method, approved_at, shipping_address, stock_deducted, recipient_name, recipient_phone)
SELECT i.order_id, s.customer_id, s.staff_id, s.d, 'COMPLETED', SUM(s.qty * p.selling_price), NULL, 0,
  'COD', s.d + interval '20 minutes', c.address, true, c.full_name, c.phone
FROM seed s
JOIN seed_ids i ON i.k = s.k
JOIN public.products p ON p.id = s.product_id
JOIN public.customers c ON c.id = s.customer_id
GROUP BY i.order_id, s.customer_id, s.staff_id, s.d, c.address, c.full_name, c.phone;

INSERT INTO public.order_items (order_id, product_id, quantity, unit_price, amount)
SELECT i.order_id, s.product_id, s.qty, p.selling_price, s.qty * p.selling_price
FROM seed s JOIN seed_ids i ON i.k = s.k JOIN public.products p ON p.id = s.product_id;

-- Hóa đơn thu tiền 2 ngày sau khi đặt (doanh thu thống kê tính theo payment_date).
INSERT INTO public.invoices (invoice_code, order_id, customer_id, staff_id, subtotal_amount, discount_amount,
  voucher_code, voucher_discount, tax_amount, final_amount, payment_method, payment_status, payment_date, notes)
SELECT 'HD-' || o.id, o.id, o.customer_id, o.staff_id, o.total_amount, 0, NULL, 0, 0, o.total_amount,
  'CASH', 'PAID', o.order_date + interval '2 days', 'Đã xác nhận giao hàng thành công và thu đủ tiền COD.'
FROM public.orders o JOIN seed_ids i ON i.order_id = o.id;
COMMIT;
