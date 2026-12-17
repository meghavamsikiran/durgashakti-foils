package com.durgashakti.common.exception;

import org.junit.jupiter.api.Test;
import org.springframework.web.method.annotation.ExceptionHandlerMethodResolver;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;

/**
 * Spring builds this resolver at startup and refuses to start if two handlers claim the
 * same exception. Every service that uses shared-core fails to deploy when that happens.
 */
class GlobalExceptionHandlerMappingTest {

    @Test
    void eachExceptionHasExactlyOneHandler() {
        assertDoesNotThrow(() -> new ExceptionHandlerMethodResolver(GlobalExceptionHandler.class));
    }
}
