package furniture.config;

import java.nio.file.Path;
import java.nio.file.Paths;

import org.springframework.context.annotation.Configuration;
import org.jspecify.annotations.NonNull;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;

// Cấu hình các bước xử lý chung và đường dẫn ảnh của Spring MVC.
@Configuration
public class WebMvcConfig implements WebMvcConfigurer {
    private final AdminAccessInterceptor adminAccess;
    private final AdminActivityInterceptor adminActivity;

    public WebMvcConfig(AdminAccessInterceptor adminAccess, AdminActivityInterceptor adminActivity) {
        this.adminAccess = adminAccess;
        this.adminActivity = adminActivity;
    }

    // Chạy kiểm tra truy cập trước controller và ghi nhận thao tác sau khi xử lý API quản trị.
    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(adminAccess).addPathPatterns("/api/**");
        registry.addInterceptor(adminActivity).addPathPatterns("/api/admin/**");
    }

    // Ánh xạ URL /uploads/** sang thư mục file ảnh trên máy chủ.
    @Override
    public void addResourceHandlers(@NonNull ResourceHandlerRegistry registry) {
        Path uploadDir = Paths.get("uploads");
        registry.addResourceHandler("/uploads/**")
                .addResourceLocations(uploadDir.toAbsolutePath().toUri().toString());
    }
}
