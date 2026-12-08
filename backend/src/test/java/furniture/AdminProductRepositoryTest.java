package furniture;

import static org.junit.jupiter.api.Assertions.*;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.embedded.EmbeddedDatabaseBuilder;
import org.springframework.jdbc.datasource.embedded.EmbeddedDatabaseType;
import furniture.repository.AdminProductRepository;

// Kiểm tra truy vấn và dữ liệu sản phẩm quản trị.
class AdminProductRepositoryTest {
    @Test
    void paginationAndMissingGalleryImagesAreHandledAsClientInput() {
        var db = new EmbeddedDatabaseBuilder().generateUniqueName(true).setType(EmbeddedDatabaseType.H2).build();
        try {
            var jdbc = new JdbcTemplate(db);
            jdbc.execute("CREATE TABLE categories (id BIGINT PRIMARY KEY, name VARCHAR)");
            jdbc.execute("CREATE TABLE products (id BIGINT PRIMARY KEY, name VARCHAR, category_id BIGINT, unit VARCHAR, selling_price NUMERIC, image_url VARCHAR, quantity INT, is_active BOOLEAN, description VARCHAR, created_at TIMESTAMP)");
            jdbc.execute("CREATE TABLE product_images (id BIGINT PRIMARY KEY, product_id BIGINT, is_primary BOOLEAN)");
            var repository = new AdminProductRepository(jdbc);
            var page = repository.searchProducts(null, null, null, null, null, null, -1, 0);
            assertEquals(0, page.page());
            assertEquals(1, page.size());
            assertTrue(page.content().isEmpty());
            assertDoesNotThrow(() -> repository.searchProducts(null, null, null, null, null, null, Integer.MAX_VALUE, Integer.MAX_VALUE));
            assertThrows(IllegalArgumentException.class, () -> repository.deleteProductImage(1L, 99L));
        } finally {
            db.shutdown();
        }
    }

    @Test
    void searchMatchesSkuMaterialAndDimensionsFromDetails() {
        var db = new EmbeddedDatabaseBuilder().generateUniqueName(true).setType(EmbeddedDatabaseType.H2).build();
        try {
            var jdbc = new JdbcTemplate(db);
            jdbc.execute("CREATE TABLE categories (id BIGINT PRIMARY KEY, name VARCHAR)");
            jdbc.execute("CREATE TABLE products (id BIGINT PRIMARY KEY, name VARCHAR, category_id BIGINT, unit VARCHAR, selling_price NUMERIC, image_url VARCHAR, quantity INT, is_active BOOLEAN, description VARCHAR, created_at TIMESTAMP)");
            jdbc.execute("CREATE TABLE product_images (id BIGINT PRIMARY KEY, product_id BIGINT, is_primary BOOLEAN)");
            jdbc.execute("CREATE TABLE product_details (product_id BIGINT PRIMARY KEY, sku VARCHAR, material VARCHAR, dimensions VARCHAR)");
            jdbc.execute("INSERT INTO categories VALUES (1, 'Sofa')");
            jdbc.execute("INSERT INTO products VALUES (1, 'Sofa Cozy', 1, 'Chiếc', 100, NULL, 3, TRUE, NULL, CURRENT_TIMESTAMP), (2, 'Bàn Walnut', 1, 'Chiếc', 200, NULL, 3, TRUE, NULL, CURRENT_TIMESTAMP)");
            jdbc.execute("INSERT INTO product_details VALUES (1, 'SF-COZY-021', 'Vải nỉ', '85cm x 80cm'), (2, 'BA-WALNUT-022', 'Gỗ óc chó', '180cm x 90cm')");
            var repository = new AdminProductRepository(jdbc);

            assertEquals(1L, repository.searchProducts(null, "sf-cozy", null, null, null, null, 0, 10).content().get(0).id());
            assertEquals(2L, repository.searchProducts(null, "óc chó", null, null, null, null, 0, 10).content().get(0).id());
            assertEquals(1, repository.searchProducts(null, "180cm", null, null, null, null, 0, 10).totalElements());
            assertEquals(0, repository.searchProducts(null, "không có", null, null, null, null, 0, 10).totalElements());
            // Gõ không dấu / khác hoa thường vẫn ra: "ban walnut" → "Bàn Walnut", "GO OC CHO" → chất liệu "Gỗ óc chó".
            assertEquals(2L, repository.searchProducts(null, "ban walnut", null, null, null, null, 0, 10).content().get(0).id());
            assertEquals(2L, repository.searchProducts(null, "GO OC CHO", null, null, null, null, 0, 10).content().get(0).id());
            assertEquals(1L, repository.searchProducts(null, "vai ni", null, null, null, null, 0, 10).content().get(0).id());
            // Khoảng giá (giá 100 và 200), có biên.
            var bd = (java.util.function.IntFunction<java.math.BigDecimal>) java.math.BigDecimal::valueOf;
            assertEquals(2, repository.searchProducts(null, null, null, null, bd.apply(100), bd.apply(200), 0, 10).totalElements());
            assertEquals(2L, repository.searchProducts(null, null, null, null, bd.apply(150), null, 0, 10).content().get(0).id());
            assertEquals(1L, repository.searchProducts(null, null, null, null, null, bd.apply(150), 0, 10).content().get(0).id());
            assertEquals(0, repository.searchProducts(null, "cozy", null, null, bd.apply(150), null, 0, 10).totalElements());
        } finally {
            db.shutdown();
        }
    }

    @Test
    void orderCodeSearchTermsBecomeExactOrderIds() {
        assertEquals("86", furniture.repository.AdminOrderRepository.orderIdPattern("#86"));
        assertEquals("86", furniture.repository.AdminOrderRepository.orderIdPattern(" FUNI-2026-000086 "));
        assertEquals("86", furniture.repository.AdminOrderRepository.orderIdPattern("funi-2026-86"));
        assertEquals("%86%", furniture.repository.AdminOrderRepository.orderIdPattern("86"));
        assertEquals("%Lan%", furniture.repository.AdminOrderRepository.orderIdPattern("Lan"));
    }
}
