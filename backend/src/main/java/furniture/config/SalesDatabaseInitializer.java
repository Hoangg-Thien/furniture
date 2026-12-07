package furniture.config;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import javax.sql.DataSource;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.FileSystemResource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;

// Nạp lược đồ và các bản cập nhật SQL khi backend khởi động.
@Component
@Order(1)
public class SalesDatabaseInitializer implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(SalesDatabaseInitializer.class);
    private final DataSource dataSource;

    public SalesDatabaseInitializer(DataSource dataSource) {
        this.dataSource = dataSource;
    }

    // Kiểm tra bảng hiện có để chọn khởi tạo dữ liệu mẫu hoặc chỉ bổ sung schema.
    @Override
    public void run(String... args) {
        try (Connection conn = dataSource.getConnection();
             Statement st = conn.createStatement()) {

            // Kiểm tra xem bảng products đã tồn tại và có dữ liệu chưa
            boolean alreadyPopulated = false;
            try (ResultSet rs = st.executeQuery("SELECT COUNT(*) FROM public.products")) {
                if (rs.next() && rs.getInt(1) > 0) {
                    alreadyPopulated = true;
                }
            } catch (Exception ignored) {
                // Bảng chưa tồn tại, cần chạy sales.sql
            }

            if (alreadyPopulated) {
                new ResourceDatabasePopulator(new ClassPathResource("staff_permissions.sql")).populate(conn);
                new ResourceDatabasePopulator(new ClassPathResource("product_audit.sql")).populate(conn);
                new ResourceDatabasePopulator(new ClassPathResource("admin_activity.sql")).populate(conn);
                new ResourceDatabasePopulator(new ClassPathResource("order_shipping.sql")).populate(conn);
                new ResourceDatabasePopulator(new ClassPathResource("order_stock.sql")).populate(conn);
                new ResourceDatabasePopulator(new ClassPathResource("guest_checkout.sql"), new ClassPathResource("order_checkout.sql")).populate(conn);
                new ResourceDatabasePopulator(new ClassPathResource("voucher_types.sql")).populate(conn);
                st.execute(new ClassPathResource("member_vouchers.sql").getContentAsString(StandardCharsets.UTF_8));
                new ResourceDatabasePopulator(new ClassPathResource("receipt_inspection.sql")).populate(conn);
                new ResourceDatabasePopulator(new ClassPathResource("contact_requests.sql")).populate(conn);
                st.execute(new ClassPathResource("product_images.sql").getContentAsString(StandardCharsets.UTF_8));
                log.info("Supabase database đã có dữ liệu từ sales.sql. Bỏ qua khởi tạo.");
                try (ResultSet rs = st.executeQuery("SELECT COUNT(*) FROM public.users")) {
                    if (rs.next()) log.info("users count: {}", rs.getInt(1));
                }
                try (ResultSet rs = st.executeQuery("SELECT COUNT(*) FROM public.customers")) {
                    if (rs.next()) log.info("customers count: {}", rs.getInt(1));
                }
                return;
            }

            // Tìm file sales.sql
            Path[] candidatePaths = new Path[] {
                Paths.get("../database/sales.sql"),
                Paths.get("database/sales.sql"),
                Paths.get("furniture/database/sales.sql"),
                Paths.get("c:/Users/Lenovo/OneDrive/Desktop/SE_project/furniture/database/sales.sql")
            };

            Path salesSqlPath = null;
            for (Path candidate : candidatePaths) {
                if (Files.exists(candidate)) {
                    salesSqlPath = candidate;
                    break;
                }
            }

            if (salesSqlPath == null) {
                log.error("Không tìm thấy file sales.sql!");
                return;
            }

            log.info("Đang nạp schema và dữ liệu từ: {}", salesSqlPath.toAbsolutePath());
            st.execute(Files.readString(salesSqlPath));
            new ResourceDatabasePopulator(new FileSystemResource(salesSqlPath.resolveSibling("admin_schema_extension.sql"))).populate(conn);
            st.execute("ALTER TABLE public.categories ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true");
            new ResourceDatabasePopulator(new ClassPathResource("staff_permissions.sql")).populate(conn);
            new ResourceDatabasePopulator(new ClassPathResource("product_audit.sql")).populate(conn);
            new ResourceDatabasePopulator(new ClassPathResource("admin_activity.sql")).populate(conn);
            new ResourceDatabasePopulator(new ClassPathResource("order_shipping.sql")).populate(conn);
            new ResourceDatabasePopulator(new ClassPathResource("order_stock.sql")).populate(conn);
            new ResourceDatabasePopulator(new ClassPathResource("guest_checkout.sql"), new ClassPathResource("order_checkout.sql")).populate(conn);
            new ResourceDatabasePopulator(new ClassPathResource("voucher_types.sql")).populate(conn);
            new ResourceDatabasePopulator(new ClassPathResource("receipt_inspection.sql")).populate(conn);
            new ResourceDatabasePopulator(new ClassPathResource("contact_requests.sql")).populate(conn);
            st.execute(new ClassPathResource("product_images.sql").getContentAsString(StandardCharsets.UTF_8));

            st.execute(new ClassPathResource("member_vouchers.sql").getContentAsString(StandardCharsets.UTF_8));

            // Kiểm tra kết quả
            try (ResultSet rs = st.executeQuery("SELECT COUNT(*) FROM public.products")) {
                if (rs.next()) log.info("public.products count: {}", rs.getInt(1));
            }
            try (ResultSet rs = st.executeQuery("SELECT COUNT(*) FROM public.users")) {
                if (rs.next()) log.info("public.users count: {}", rs.getInt(1));
            }
            try (ResultSet rs = st.executeQuery("SELECT COUNT(*) FROM public.customers")) {
                if (rs.next()) log.info("public.customers count: {}", rs.getInt(1));
            }

        } catch (Exception e) {
            log.error("Lỗi khi khởi tạo database từ sales.sql", e);
        }
    }
}
