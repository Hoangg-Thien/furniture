# Ôn tập vấn đáp — Phần THỐNG KÊ (Admin)

> Ngữ cảnh: cô có thể bắt **tự tay code lại 1 hàm có sẵn trong đồ án** (không phải hàm mới).
> Mục tiêu: hiểu file nào chứa gì, luồng gọi, và code lại được các hàm thống kê (đặc biệt theo quý / theo năm).

## Luồng chung

```
Frontend (AdminReportsManagement.jsx)
  → Controller  (nhận URL + tham số, trả JSON)
  → Service     (kiểm tra đầu vào, xử lý Java thêm)
  → Repository  (SQL bằng JdbcTemplate → DTO record)
  → PostgreSQL
```

File:
- `backend/src/main/java/furniture/controller/AdminStatisticsController.java`
- `backend/src/main/java/furniture/service/AdminStatisticsService.java`
- `backend/src/main/java/furniture/repository/AdminStatisticsRepository.java`
- DTO: `backend/src/main/java/furniture/model/admin/statistics/*.java`
- Frontend: `frontend/src/admin/AdminReportsManagement.jsx`

## 1. Controller — base `/api/admin/statistics`

| Dòng | Hàm | API | Chức năng |
|---|---|---|---|
| 39 | `handleInvalidRange` | — | `IllegalArgumentException` → HTTP 400 `{message}` |
| 45 | `getOverview` | `/overview?fromDate&toDate` | Thẻ tổng quan dashboard |
| 54 | `getRevenueTrend` | `/revenue-trend` | Biểu đồ doanh thu theo ngày |
| 63 | `getCategoryShare` | `/category-share` | Biểu đồ tròn tỷ trọng danh mục |
| 72 | `getTopProducts` | `/top-products?limit=5` | Sản phẩm bán chạy |
| 80 | `getDeadStock` | `/dead-stock?limit=5` | Hàng tồn lâu không bán |
| 88 | `getProductSales` | `/product-sales?period=quarter&year=2026` | Top 5 SP theo tháng / quý / năm |
| 97 | `getVoucherEfficiency` | `/voucher-efficiency` | Hiệu quả voucher |
| 103 | `exportSalesExcel` | `/export-excel` | Tải file Excel (header `Content-Disposition: attachment`) |

## 2. Service

| Dòng | Hàm | Chức năng |
|---|---|---|
| 41 | `getOverview` | `validateDateRange` → repo |
| 47 | `getDailyRevenueTrend` | như trên |
| 53 | `getCategoryRevenueShare` | như trên |
| 59 | `getTopSellingProducts` | gọi thẳng repo |
| 64 | `getDeadStockProducts` | gọi thẳng repo |
| 69 | `getProductMonthlySales` | kiểm tra khoảng năm (from ≤ to, tối đa 10 năm) → repo |
| 77 | `getProductSalesByPeriod` | **gom tháng → cột tháng/quý/năm, cộng tổng, sắp xếp, lấy top 5** |
| 116 | `getVoucherEfficiency` | gọi thẳng repo |
| 121 | `exportSalesExcel` | lấy dữ liệu repo rồi tự ghi file Excel dạng XML |
| 308 | `validateDateRange` | null → mặc định 30 ngày gần nhất; bắt đầu sau kết thúc → lỗi |
| 317 | `escapeXml` | thay `& < > " '` để file Excel không hỏng |

## 3. Repository

| Dòng | Hàm | SQL làm gì |
|---|---|---|
| 36 | `getOverview` | 7 truy vấn: doanh thu (invoice `PAID`), doanh thu kỳ trước → % tăng trưởng, số đơn + tỷ lệ hoàn thành, số món bán, SP tồn < 5, số khách, chi phí nhập; lợi nhuận = doanh thu − chi phí nhập |
| 134 | `getDailyRevenueTrend` | `GROUP BY` ngày trên `invoices` + `purchase_receipts`, gộp bằng `TreeMap` (tự sắp theo ngày) |
| 201 | `getCategoryRevenueShare` | `categories LEFT JOIN products LEFT JOIN order_items` (đơn `COMPLETED`), Java tính % |
| 245 | `getTopSellingProducts` | `SUM(quantity)` theo SP, `ORDER BY sold_qty DESC LIMIT ?` |
| 272 | `getDeadStockProducts` | số ngày không bán = now − `MAX(order_date)`, `NULLS FIRST` = chưa bán bao giờ lên đầu |
| 299 | `getProductMonthlySales` | `GROUP BY` SP, năm, tháng (`EXTRACT`) — nguồn dữ liệu cho thống kê quý/năm |
| 323 | `getVoucherEfficiency` | `vouchers JOIN promotion_programs LEFT JOIN orders/invoices` |
| 348 | `getSalesExportRecords` | danh sách hóa đơn + khách để xuất Excel |

## 4. Thống kê THEO THÁNG / QUÝ / NĂM (hàm khó nhất — ôn kỹ)

### Ý tưởng
1. Repo lấy số bán **theo từng tháng** của từng sản phẩm (`getProductMonthlySales`).
2. Service đổi mỗi dòng (sản phẩm, năm, tháng) sang **đúng cột**:
   - `month`   → 12 cột: `cột = tháng - 1`
   - `quarter` → 4 cột:  `cột = (tháng - 1) / 3`  (T1-3 → Q1=0, T4-6 → Q2=1, T7-9 → Q3=2, T10-12 → Q4=3)
   - `year`    → 5 cột (5 năm tới năm đang chọn): `cột = năm - fromYear`, với `fromYear = year - 4`
3. Cộng dồn vào `Map<productId, ProductPeriodSalesDto>`.
4. Tính tổng, sắp xếp (số lượng giảm → tiền giảm → id tăng), lấy 5.

### Repository (nguồn dữ liệu)
📍 `backend/src/main/java/furniture/repository/AdminStatisticsRepository.java` dòng **299–320**
```java
public List<ProductMonthlySalesDto> getProductMonthlySales(int fromYear, int toYear) {
    String sql = """
            SELECT p.id, p.name,
                   CAST(EXTRACT(YEAR FROM o.order_date) AS INT) AS sale_year,
                   CAST(EXTRACT(MONTH FROM o.order_date) AS INT) AS sale_month,
                   SUM(oi.quantity) AS qty, SUM(oi.amount) AS revenue
            FROM public.order_items oi
            JOIN public.orders o ON o.id = oi.order_id
            JOIN public.products p ON p.id = oi.product_id
            WHERE o.status = 'COMPLETED' AND o.order_date >= ? AND o.order_date < ?
            GROUP BY p.id, p.name, CAST(EXTRACT(YEAR FROM o.order_date) AS INT), CAST(EXTRACT(MONTH FROM o.order_date) AS INT)
            ORDER BY sale_year, sale_month, p.id
            """;
    return jdbcTemplate.query(sql, (rs, rowNum) -> new ProductMonthlySalesDto(
            rs.getLong("id"), rs.getString("name"),
            rs.getInt("sale_year"), rs.getInt("sale_month"),
            rs.getLong("qty"), rs.getBigDecimal("revenue")
    ), LocalDate.of(fromYear, 1, 1).atStartOfDay(), LocalDate.of(toYear + 1, 1, 1).atStartOfDay());
}
```
- Khoảng ngày: `>= 1/1/fromYear` và `< 1/1/(toYear+1)` → lấy trọn năm, không lo giờ phút cuối ngày.

### Service
📍 `backend/src/main/java/furniture/service/AdminStatisticsService.java` — `getProductMonthlySales` dòng **69–74**, `getProductSalesByPeriod` dòng **77–113**
```java
public List<ProductMonthlySalesDto> getProductMonthlySales(int fromYear, int toYear) {
    if (fromYear < 1900 || toYear > 9999 || fromYear > toYear || toYear - fromYear > 9) {
        throw new IllegalArgumentException("Khoảng năm không hợp lệ");
    }
    return statisticsRepository.getProductMonthlySales(fromYear, toYear);
}

public List<ProductPeriodSalesDto> getProductSalesByPeriod(String period, int year) {
    int columnCount = switch (period) {
        case "month" -> 12;
        case "quarter" -> 4;
        case "year" -> 5;
        default -> throw new IllegalArgumentException("Kỳ thống kê không hợp lệ");
    };
    int fromYear = "year".equals(period) ? year - 4 : year;

    Map<Long, ProductPeriodSalesDto> products = new HashMap<>();
    for (ProductMonthlySalesDto row : getProductMonthlySales(fromYear, year)) {
        int column = switch (period) {
            case "month" -> row.month() - 1;
            case "quarter" -> (row.month() - 1) / 3;
            default -> row.year() - fromYear;
        };
        ProductPeriodSalesDto product = products.computeIfAbsent(row.productId(), id -> {
            BigDecimal[] revenues = new BigDecimal[columnCount];
            Arrays.fill(revenues, BigDecimal.ZERO);
            return new ProductPeriodSalesDto(id, row.productName(), new long[columnCount], revenues, 0, BigDecimal.ZERO);
        });
        product.quantities()[column] += row.quantity();
        product.revenues()[column] = product.revenues()[column].add(row.revenue());
    }

    return products.values().stream()
            .map(p -> new ProductPeriodSalesDto(p.productId(), p.productName(), p.quantities(), p.revenues(),
                    Arrays.stream(p.quantities()).sum(),
                    Arrays.stream(p.revenues()).reduce(BigDecimal.ZERO, BigDecimal::add)))
            .sorted(Comparator.comparingLong(ProductPeriodSalesDto::totalQuantity).reversed()
                    .thenComparing(ProductPeriodSalesDto::totalRevenue, Comparator.reverseOrder())
                    .thenComparing(ProductPeriodSalesDto::productId))
            .limit(5)
            .toList();
}
```

### Controller
📍 `backend/src/main/java/furniture/controller/AdminStatisticsController.java` dòng **87–93**
```java
@GetMapping("/product-sales")
public ResponseEntity<List<ProductPeriodSalesDto>> getProductSales(
        @RequestParam(defaultValue = "quarter") String period,
        @RequestParam int year) {
    return ResponseEntity.ok(statisticsService.getProductSalesByPeriod(period, year));
}
```

### Frontend gọi
📍 `frontend/src/admin/AdminReportsManagement.jsx` dòng **82**: `fetchStatistics(\`product-sales?period=${salesMode}&year=${salesYear}\`)`

### Câu cô hay hỏi
- **Vì sao lấy theo tháng rồi mới gom ở Java?** 1 truy vấn dùng chung cho cả 3 kiểu (tháng/quý/năm), chỉ đổi công thức cột.
- **`computeIfAbsent` làm gì?** Sản phẩm chưa có trong Map thì tạo mới (mảng toàn 0), có rồi thì lấy ra cộng tiếp.
- **Vì sao `Arrays.fill(revenues, BigDecimal.ZERO)`?** Mảng `BigDecimal` mặc định là `null`, `.add()` sẽ lỗi NullPointerException. Mảng `long` mặc định đã là 0.
- **Vì sao dùng `BigDecimal` cho tiền?** `double` sai số làm tròn.
- **Chỉ tính đơn nào?** `status = 'COMPLETED'` (đã giao); đơn hủy/chưa giao không tính.
- **Theo năm là mấy năm?** 5 năm: `year-4` → `year`.

## 5. Các hàm ngắn dễ bị bắt code tay

### validateDateRange (service)
📍 `backend/src/main/java/furniture/service/AdminStatisticsService.java` dòng **308–314**
```java
private void validateDateRange(LocalDate fromDate, LocalDate toDate) {
    LocalDate start = fromDate != null ? fromDate : LocalDate.now().minusDays(29);
    LocalDate end = toDate != null ? toDate : LocalDate.now();
    if (start.isAfter(end)) {
        throw new IllegalArgumentException("Ngày bắt đầu không được sau ngày kết thúc");
    }
}
```

### Top sản phẩm bán chạy (repo)
📍 `backend/src/main/java/furniture/repository/AdminStatisticsRepository.java` dòng **245–269**
```java
public List<TopProductDto> getTopSellingProducts(int limit) {
    int max = limit == 0 ? Integer.MAX_VALUE : limit > 0 ? limit : 5;
    String sql = """
            SELECT p.id, p.name, p.image_url, COALESCE(p.unit, 'cái') AS unit,
                   p.quantity AS current_stock,
                   COALESCE(SUM(CASE WHEN o.id IS NOT NULL THEN oi.quantity ELSE 0 END), 0) AS sold_qty,
                   COALESCE(SUM(CASE WHEN o.id IS NOT NULL THEN oi.amount ELSE 0 END), 0) AS total_revenue
            FROM public.products p
            LEFT JOIN public.order_items oi ON oi.product_id = p.id
            LEFT JOIN public.orders o ON o.id = oi.order_id AND o.status = 'COMPLETED'
            GROUP BY p.id, p.name, p.image_url, p.unit, p.quantity
            ORDER BY sold_qty DESC, total_revenue DESC, p.id ASC
            LIMIT ?
            """;
    return jdbcTemplate.query(sql, (rs, rowNum) -> new TopProductDto(
            rs.getLong("id"), rs.getString("name"), rs.getString("image_url"), rs.getString("unit"),
            rs.getLong("sold_qty"), rs.getBigDecimal("total_revenue"), rs.getInt("current_stock")
    ), max);
}
```
- `CASE WHEN o.id IS NOT NULL`: điều kiện `COMPLETED` nằm trong `ON` của LEFT JOIN, nên dòng của đơn chưa hoàn thành vẫn còn nhưng `o.id` = NULL → không cộng.

### % tăng trưởng (trong getOverview của repo)
📍 `backend/src/main/java/furniture/repository/AdminStatisticsRepository.java` dòng **51–69** (nằm trong `getOverview` dòng 36–131; câu SQL doanh thu kỳ này ở dòng 42–45)
```java
// 2. Tính % tăng trưởng so với kỳ trước (same duration)
long days = java.time.Duration.between(start, end).toDays();
LocalDateTime prevStart = start.minusDays(days);
LocalDateTime prevEnd = start;

BigDecimal prevRevenue = jdbcTemplate.queryForObject("""
        SELECT COALESCE(SUM(final_amount), 0)
        FROM public.invoices
        WHERE payment_status = 'PAID' AND payment_date >= ? AND payment_date < ?
        """, BigDecimal.class, prevStart, prevEnd);

Double growthPercent = 0.0;
if (prevRevenue != null && prevRevenue.compareTo(BigDecimal.ZERO) > 0) {
    growthPercent = totalRevenue.subtract(prevRevenue)
            .divide(prevRevenue, 4, RoundingMode.HALF_UP)
            .multiply(BigDecimal.valueOf(100)).doubleValue();
} else if (totalRevenue.compareTo(BigDecimal.ZERO) > 0) {
    growthPercent = 100.0;
}
```

### % theo danh mục (getCategoryRevenueShare, phần Java)
📍 `backend/src/main/java/furniture/repository/AdminStatisticsRepository.java` — cả hàm dòng **201–242**, phần SQL dòng 205–216, phần Java tính % dòng **220–241**
- Vòng 1: cộng `total` = tổng doanh thu mọi danh mục.
- Vòng 2: `pct = rev / total * 100` (nếu `total > 0`, không thì 0).

### Hàng tồn lâu (repo)
📍 `backend/src/main/java/furniture/repository/AdminStatisticsRepository.java` dòng **272–296**
- `days_idle = EXTRACT(DAY FROM now - MAX(o.order_date))`
- `WHERE p.is_active = true AND p.quantity > 0`
- `ORDER BY days_idle DESC NULLS FIRST` → SP chưa bán lần nào (NULL) lên đầu.

## 6. Kiến thức chung cần nói được
- `COALESCE(SUM(...), 0)`: không có dòng → `SUM` = NULL → đổi thành 0.
- `LEFT JOIN` giữ cả dòng không có đơn; `JOIN` chỉ lấy dòng khớp.
- Dùng `?` (tham số) chứ không cộng chuỗi → chống SQL injection.
- Doanh thu tổng quan tính theo **hóa đơn `PAID`**; top SP / danh mục / theo kỳ tính theo **đơn `COMPLETED`**.
- Lỗi đầu vào: service `throw IllegalArgumentException` → `@ExceptionHandler` trong controller trả 400.

## 7. TÌM KIẾM NÂNG CAO (các trang admin)

> Tìm kiếm nâng cao = **kết hợp nhiều điều kiện cùng lúc**: từ khóa + lọc theo loại/trạng thái + **lọc theo khoảng** (giá, ngày, tiền) + phân trang.
> Số dòng tính theo nhánh `test/error` sau khi sửa ngày 08/12/2026.

### Khuôn chung ở backend (nói được là ăn điểm)
```java
StringBuilder whereClause = new StringBuilder(" WHERE 1=1 ");   // luôn đúng → các điều kiện sau chỉ việc nối "AND ..."
List<Object> params = new ArrayList<>();                         // mỗi dấu ? trong SQL = 1 phần tử, đúng thứ tự
if (search != null && !search.trim().isEmpty()) { whereClause.append(" AND LOWER(cột) LIKE ? "); params.add("%" + từKhóa + "%"); }
if (minPrice != null) { whereClause.append(" AND giá >= ? "); params.add(minPrice); }
if (maxPrice != null) { whereClause.append(" AND giá <= ? "); params.add(maxPrice); }
// 1) SELECT COUNT(*) ... + whereClause  → tổng số dòng để tính số trang
// 2) SELECT ... + whereClause + ORDER BY ... LIMIT ? OFFSET ?   (offset = page * size)
```
- `?` thay vì cộng chuỗi → **chống SQL injection**.
- Bộ lọc nào để trống / `ALL` thì không nối → không lọc theo nó.

### Bảng tổng hợp

| Trang | Tiêu chí | Mức |
|---|---|---|
| **Sản phẩm** | từ khóa (tên, mô tả, SKU, chất liệu, kích thước — **không phân biệt dấu**) + danh mục + tồn thấp + trạng thái + **khoảng giá** + phân trang | ✅ Nâng cao |
| **Đơn hàng** | từ khóa (mã đơn `#86` / `FUNI-2026-000086`, tên, SĐT, địa chỉ, nhân viên, voucher) + trạng thái + **khoảng ngày** + phân trang | ✅ Nâng cao |
| **Hóa đơn** | từ khóa (mã HĐ, mã đơn, tên, SĐT) + trạng thái + **khoảng ngày** + phân trang | ✅ Nâng cao |
| **Khách hàng** | từ khóa (tên, SĐT, email, username, địa chỉ) + hạng + **khoảng chi tiêu** + phân trang | ✅ Nâng cao |
| **Khuyến mãi** | từ khóa không dấu + trạng thái + thời gian (đang chạy/sắp tới/hết hạn); voucher: chương trình + loại + trạng thái | ✅ Nâng cao (lọc ở frontend) |
| Tài khoản | username + vai trò + trạng thái | Lọc nhiều tiêu chí |
| Nhân viên / Danh mục / Liên hệ | từ khóa + trạng thái | Tìm kiếm thường + 1 bộ lọc |
| Nhà cung cấp | chỉ từ khóa | Tìm kiếm thường |

### 7.1 Sản phẩm (ôn kỹ nhất — có khoảng giá + không dấu)

| Tầng | Vị trí | Làm gì |
|---|---|---|
| Frontend | `frontend/src/admin/AdminProductManagement.jsx` **111** `fetchProducts` | Gắn `categoryId, search, lowStock, status, minPrice, maxPrice, page, size` vào URL (dòng 126–134) |
| | dòng **702** | 2 ô "Giá bán (đ): Từ – Đến", Enter để lọc |
| | dòng **168** `handleResetFilters` | Đặt lại tất cả bộ lọc kể cả giá |
| Controller | `backend/.../controller/AdminProductController.java` **47** `getProducts` | Nhận `minPrice`, `maxPrice` (BigDecimal); lỗi → 400 |
| Service | `backend/.../service/AdminProductService.java` **57** `searchProducts` | Dòng **60**: giá từ > giá đến → `IllegalArgumentException` |
| Repository | `backend/.../repository/AdminProductRepository.java` **121** `searchProducts` | Ghép `WHERE` + phân trang |
| | dòng **104–118** | `VI_ACCENTED`/`VI_PLAIN`, `unaccentSql(cột)`, `unaccent(từ khóa)` → tìm không dấu |
| | dòng **134–144** | Từ khóa: tên, mô tả + `EXISTS` trên `product_details` (SKU, chất liệu, kích thước) |
| | dòng **146–154** | Khoảng giá: `selling_price >= ?`, `<= ?` |
| | dòng **165**, **179** | `COUNT(*)` rồi `LIMIT ? OFFSET ?` |

**Tìm không dấu hoạt động thế nào:**
- Java: `unaccent("Sofa Góc")` → `"sofa goc"` (Normalizer NFD bỏ dấu, `đ → d`, chữ thường).
- SQL: `TRANSLATE(LOWER(COALESCE(p.name,'')), 'àáạ...đ', 'aaa...d') LIKE '%sofa goc%'` → cột cũng bị bỏ dấu, nên gõ có dấu hay không đều ra.
- Vì sao không dùng `unaccent` của Postgres? Database chưa cài extension đó; `TRANSLATE` có sẵn, chạy cả Postgres lẫn H2 (test).

**Vì sao dùng `EXISTS` cho SKU/chất liệu?** Thông tin nằm ở bảng `product_details`. Nếu `JOIN` thì có thể nhân bản dòng sản phẩm, làm sai `COUNT(*)` và phân trang; `EXISTS` chỉ hỏi "có dòng chi tiết khớp không".

### 7.2 Đơn hàng

| Tầng | Vị trí | Làm gì |
|---|---|---|
| Frontend | `AdminOrderManagement.jsx` **163** `fetchOrders` | Gửi `status, search, fromDate, toDate, page, size` |
| Controller | `AdminOrderController.java` **43** `getOrders` | Nhận tham số, ngày dạng ISO |
| Repository | `AdminOrderRepository.java` **94** `findOrders` | Dòng **105** trạng thái, **110** từ khóa (6 cột), **130–138** khoảng ngày, **174** `LIMIT/OFFSET` |
| | dòng **27–38** `ORDER_CODE` + `orderIdPattern` | `#86` / `FUNI-2026-000086` → so khớp **đúng** đơn 86; gõ `86` → tìm một phần `%86%` |

### 7.3 Hóa đơn

| Tầng | Vị trí | Làm gì |
|---|---|---|
| Frontend | `AdminInvoiceManagement.jsx` **216** `fetchInvoices` | Gửi `search, paymentStatus, fromDate, toDate, page, size` (dòng 221–227) |
| Controller | `AdminInvoiceController.java` **47–59** `getInvoices` | Nhận tham số lọc |
| Repository | `AdminInvoiceRepository.java` **111** `findInvoices` | **120** `WHERE 1=1`, **123–130** từ khóa (mã HĐ, **mã đơn** dùng `orderIdPattern`, tên, SĐT), **131–149** phương thức/trạng thái/khoảng ngày, `toDate` lấy tới 23:59:59 |

### 7.4 Khách hàng

| Tầng | Vị trí | Làm gì |
|---|---|---|
| Frontend | `AdminCustomerManagement.jsx` **81** `loadCustomers` | Gửi `keyword, tier, minSpent, maxSpent, page, size` |
| Controller | `AdminCustomerController.java` **39** `getCustomers` | Dòng **48**: nhận cả `search` (Ctrl+K) lẫn `keyword` |
| Repository | `AdminCustomerRepository.java` **32** `searchCustomers` | **52** từ khóa 5 cột, **68** hạng, **82–90** khoảng chi tiêu, **101** `ORDER BY total_spent DESC LIMIT ? OFFSET ?` |

### 7.5 Khuyến mãi (lọc ở frontend)
- `AdminPromotionManagement.jsx` **402** `displayedPrograms` (useMemo): dòng **405** `normalize` bỏ dấu, **407** lọc theo trạng thái + từ khóa + thời gian.
- Dòng **183** `scopedVouchers`, **188** `visibleVouchers`: lọc voucher theo chương trình, loại, trạng thái (hết lượt, hết hạn, lưu trữ).
- Vì sao lọc ở frontend? Danh sách chương trình ít, tải một lần rồi lọc ngay không cần gọi lại server.

### 7.6 Tìm nhanh Ctrl+K
- `AdminGlobalSearchModal.jsx` **43** `sources`: gọi song song sản phẩm, đơn hàng, khách hàng với `?search=...&size=3` (dòng **78**). Hưởng luôn các cải tiến ở trên (không dấu, SKU, `#86`).

### Câu trả lời mẫu
> "Tìm kiếm nâng cao trong đồ án kết hợp nhiều điều kiện: từ khóa trên nhiều cột, lọc theo danh mục hoặc trạng thái, lọc theo khoảng giá hoặc khoảng ngày, có phân trang. Backend dựng câu SQL động trên nền `WHERE 1=1`, mỗi bộ lọc có giá trị thì nối thêm `AND`, tham số truyền qua `?` để chống SQL injection. Riêng sản phẩm tìm được không dấu nhờ bỏ dấu cả từ khóa (Java) lẫn cột (TRANSLATE trong SQL)."

## 8. Prompt dán vào session mới
```
Đọc file ON_TAP_THONG_KE.md ở thư mục gốc project. Tui đang ôn vấn đáp đồ án,
cô có thể bắt code tay lại hàm thống kê có sẵn (nhất là thống kê theo quý / theo năm).
Hãy [giải thích từng dòng hàm ... | ra đề cho tui tự viết lại hàm ... rồi chấm].
```
